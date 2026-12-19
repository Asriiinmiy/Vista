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

try {
  const place = 'hz-bridge',
    spot = '',
    taken = Date.now(),
    loc = { place, spot, taken, lat: 30.2604, lng: 120.1425, accuracy: 8 }
  for (const patch of [
    { lat: 31 },
    { accuracy: 170 },
    { taken: taken - 90000 },
    { lat: 30.26166 },
    { spot: 'not-found' },
  ])
    assert.ok((await a.call('/vicinity', 'POST', { ...loc, ...patch })).reason)
  const { proof } = await a.call('/vicinity', 'POST', loc)
  assert.ok(proof)
  const v = {
    id: randomUUID(),
    place,
    spot,
    images: [],
    text: '合成验收',
    fields: {},
    observedAt: taken,
    proof,
  }
  await b.call('/observations', 'POST', v, 403)
  await a.call('/observations', 'POST', { ...v, spot: 'hz-bridge-inside' }, 403)
  await a.call('/observations', 'POST', v)
  await a.call('/observations', 'POST', { ...v, id: randomUUID() }, 403)
  const event = (await a.call('/workspace')).observations.find((x) => x.id === v.id)
  assert.ok(event && !event.proof && !event.lat && !event.lng)
  console.log('vicinity passed')
  const path = '/trips/' + id,
    date = '2027-08-18'
  const stop = () => ({
    id: randomUUID(),
    name: '断桥残雪',
    kind: '景点',
    place,
    date,
    zone: 'Asia/Shanghai',
    toZone: 'Asia/Shanghai',
    currency: 'CNY',
    price: 0,
    costType: '预计',
    locked: false,
    status: '计划中',
    shareTime: true,
    sharePlace: true,
    note: 'private',
    reminders: [],
  })
  const t = {
    id,
    name: '假日',
    photo: 'lake',
    days: [{ id: randomUUID(), date }],
    items: [stop(), { ...stop(), sharePlace: false, shareTime: false }],
  }
  await a.call(path + '?version=0', 'PUT', t)
  const act = (action, by = a, role = 'edit', status = 200, invitation) =>
    by.call(path + '/members', 'POST', { actor: b.id, role, action, invitation }, status)
  const read = async (user) => (await user.call('/workspace')).trips.find((t) => t.id === id)
  const invite = async () => {
    await act('invite')
    return (await b.call('/invitations'))[0].invitation
  }
  const no = await invite()
  await act('decline', b, 'edit', 200, no)
  await act('accept', b, 'edit', 409, no)
  const yes = await invite()
  await act('invite', a, 'edit', 409)
  assert.equal(await read(b), undefined)
  await act('accept', b, 'edit', 200, yes)
  const copy = await read(b)
  assert.equal(copy.items.length, 1)
  assert.equal(copy.items[0].note, '')
  copy.items.push(stop())
  await b.call(path + '?version=1', 'PUT', copy)
  const after = await read(a)
  assert.equal(after.items.length, 3)
  assert.equal(after.items[0].note, 'private')
  await a.call(path + '?version=1', 'PUT', t, 409)
  await act('role', a, 'view')
  await b.call(path + '?version=2', 'PUT', copy, 403)
  await act('remove')
  assert.equal(await read(b), undefined)
  await b.call(path + '?version=2', 'PUT', copy, 403)
  console.log('trip sharing passed')
} finally {
  await browser.close()
}
