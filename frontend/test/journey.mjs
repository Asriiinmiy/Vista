import { chromium } from 'playwright-core'
import { randomBytes, randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { choose } from './controls.mjs'
const base = 'http://127.0.0.1:5173'
const api = base + '/api/v1'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
const id = randomUUID()
const errors = []
async function member() {
  const r = await fetch(api + '/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'visitor_' + randomBytes(4).toString('hex'),
      password: randomBytes(14).toString('hex'),
    }),
  })
  const { token, data } = await r.json()
  async function call(path, method = 'GET', body, status = 200) {
    const r = await fetch(api + '/me' + path, {
      method,
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    assert.equal(r.status, status, path)
    if (r.headers.get('content-type')?.includes('json')) return r.json()
  }
  return { call, token, id: data.id }
}
const [a, b] = await Promise.all([member(), member()])
const page = async (user, width) => {
  const p = await browser.newPage({ viewport: { width, height: 844 }, locale: 'zh-CN' })
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(14000)
  if (user) await p.addInitScript((t) => sessionStorage.setItem('Vista:access', t), user.token)
  return p
}
const go = async (p, path) => {
  await p.goto(base + path)
  await p.locator('main>*').first().waitFor({ state: 'attached' })
}
const button = (p, name) => p.getByRole('button', { name, exact: true })
const snap = async (p, name) => {
  await p.waitForTimeout(550)
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), p.viewportSize().width)
  await p.screenshot({ path: '../docs/ui/connected/' + name + '-' + p.viewportSize().width + '.png' })
}

import { readFile } from 'node:fs/promises'
const day = new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10)
const stop = (name, place, locked = false) => ({
  id: randomUUID(),
  name,
  place,
  kind: '景点',
  date: day,
  zone: 'Asia/Shanghai',
  toZone: 'Asia/Shanghai',
  price: 3500,
  currency: 'CNY',
  costType: '预计',
  note: 'private marker',
  locked,
  status: '计划中',
  shareTime: false,
  sharePlace: false,
  reminders: [],
})
const one = stop('丽江古城', 'town'),
  two = stop('梅里雪山', 'snow', true)
one.start = Date.parse(day + 'T09:00:00+08:00')
const trip = {
  name: '滇西北的冬天',
  photo: 'snow',
  days: [{ id: randomUUID(), date: day }],
  items: [one, two],
}
const url = '/trips/' + id
let p
try {
  await a.call(url + '?version=0', 'PUT', trip)
  const cal = url + '/calendar'
  await b.call(cal + '?alarms=false', 'POST', undefined, 403)
  const readCal = async (token) => fetch(api + '/calendar/' + token + '.ics')
  const first = await a.call(cal + '?alarms=false', 'POST')
  const feed = await (await readCal(first.token)).text()
  assert.ok(
    feed.includes('丽江古城') && !feed.includes('private marker') && !feed.includes('滇西北的冬天'),
  )
  const second = await a.call(cal + '?alarms=true', 'POST')
  assert.equal((await readCal(first.token)).status, 404)
  const change = { version: 1, item: one.id, place: 'city' }
  await b.call(url + '/proposal', 'POST', change, 403)
  await a.call(url + '/proposal', 'POST', { ...change, item: two.id, apply: true }, 409)
  const preview = await a.call(url + '/proposal', 'POST', change)
  assert.equal(preview.after.name, '松赞林寺')
  assert.equal(preview.before.note, undefined)
  const read = async () => (await a.call('/workspace')).trips[0]
  assert.equal((await read()).version, 1)
  await a.call(url + '/proposal', 'POST', { ...change, apply: true })
  await a.call(url + '/proposal', 'POST', { ...change, apply: true }, 409)
  const saved = await read()
  assert.equal(saved.items[0].note, one.note)
  assert.equal(saved.items[1].name, two.name)
  assert.equal(saved.items[0].price, 0)
  assert.ok((await (await readCal(second.token)).text()).includes('松赞林寺'))
  await a.call(cal, 'DELETE')
  assert.equal((await readCal(second.token)).status, 404)
  console.log('PASS scoped calendar subscription, rotation, live updates and revocation')
  await a.call(url + '/mark', 'PUT', { item: one.id, active: true, version: 2 })
  await b.call(url + '/mark', 'PUT', { item: one.id, active: true, version: 2 }, 403)
  p = await page(a, 390)
  await go(p, url)
  await button(p, '路线与导出').click()
  await p.locator('dialog svg[role=img]').waitFor()
  await snap(p, 'route')
  for (const [label, pattern] of [
    ['导出日历', /BEGIN:VEVENT/],
    ['行程单', /松赞林寺/],
  ]) {
    const waiting = p.waitForEvent('download')
    await button(p, label).click()
    const data = await readFile(await (await waiting).path(), 'utf8')
    assert.match(data, pattern)
    assert.ok(!data.includes('private marker'))
  }
  await button(p, '归档行程').click()
  await p.locator('dialog').waitFor({ state: 'hidden' })
  await go(p, '/trips')
  await button(p, '已归档').click()
  await p.getByText(trip.name).waitFor()
  await go(p, '/footprints')
  await p.getByText(/走过 1 个地方/).waitFor()
  await snap(p, 'annual')
  assert.deepEqual(errors, [])
  console.log(
    'PASS side-effect-free proposal, lock, stale writes, owner rights, private check-in, archive, ICS, text, footprint and report',
  )
} catch (e) {
  console.log(
    errors,
    await p
      ?.locator('body')
      .innerText()
      .then((s) => s.slice(0, 340)),
  )
  throw e
} finally {
  await browser.close()
}
