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

const c = await member()
const team = randomUUID(),
  trip = randomUUID()
const day = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10)
const group = '/teams/' + team + '/'
const space = '/space/' + team
const act = (who, action, body, status) => who.call(space + '/' + action, 'POST', body, status)
const board = async (who) => (await who.call(space)).records
let owner = a,
  p
try {
  await a.call('/trips/' + trip + '?version=0', 'PUT', {
    name: '海边散步',
    photo: 'sea',
    days: [{ id: randomUUID(), date: day }],
    items: [],
  })
  await a.call('/teams', 'POST', {
    id: team,
    trip,
    name: '小组联调测试',
    place: 'sea',
    start: day,
    end: day,
    from: '深圳',
    interest: '摄影',
    pace: '随性',
    body: '本地自动验收',
    budget: 0,
    limit: 3,
    question: '是否可以早起？',
  })
  await act(a, 'invite', { target: b.id })
  await b.call(group + 'apply', 'POST', {}, 400)
  await b.call(group + 'apply', 'POST', { answer: '可以' })
  const me = async (who) => (await who.call('/workspace')).mates.find((m) => m.id === team)
  const app = (await me(a)).apps[0]
  assert.equal(app.answer, '可以')
  assert.equal((await me(c)).apps.length, 0)
  await a.call(group + 'approve', 'POST', { application: app.id })
  await act(b, 'notice', { text: '不能编辑公告' }, 403)
  await act(a, 'notice', { text: '集合地点改到南门，请带好水。' })
  await act(a, 'task', { target: b.id, text: '准备两瓶饮用水' })
  const task = (await board(b)).find((r) => r.kind === 'task')
  await act(b, 'toggle', task)
  await act(b, 'toggle', task, 409)
  await act(b, 'place', { place: 'sea' })
  await act(b, 'append', { place: 'sea', day: 0, version: 1 }, 403)
  await act(a, 'permission', { target: b.id, edit: true })
  await act(b, 'append', { place: 'sea', day: 0, version: 1 })
  await act(b, 'append', { place: 'lake', day: 0, version: 1 }, 409)
  assert.equal((await b.call('/workspace')).trips[0].items[0].place, 'sea')
  await act(a, 'expense', { text: '午餐', participants: [a.id, b.id], amount: 12345 })
  const expense = (await board(b)).find((r) => r.kind === 'expense')
  assert.equal(
    expense.shares.reduce((sum, x) => sum + x.amount, 0),
    12345,
  )
  await act(b, 'payment', { amount: expense.shares.find((x) => x.user === b.id).amount, target: a.id })
  const payment = (await board(a)).find((r) => r.kind === 'payment')
  await act(b, 'toggle', payment, 403)
  await act(a, 'toggle', payment)
  await act(b, 'remove', { ...payment, version: 2 }, 409)
  console.log(
    'PASS invitations, application privacy, role enforcement, conflict, odd-cent split, confirmed settlement',
  )
  p = await page(b, 390)
  await go(p, '/groups/' + team + '/space?view=AA%20%E8%B4%A6%E6%9C%AC')
  await p.getByText('已结清', { exact: true }).first().waitFor()
  await snap(p, 'ledger')
  await choose(p, '小组工具', '共同手帐')
  await button(p, '记录').click()
  await p.locator('dialog textarea').fill('傍晚，一起坐在礁石上等日落。')
  await p.locator('dialog input[type=file]').setInputFiles('public/p/sea.webp')
  await p.locator('dialog .thumb').waitFor()
  await button(p, '确认保存').click()
  await p.locator('.album img').waitFor()
  await p.locator('dialog').waitFor({ state: 'hidden' })
  await p.getByText('已更新', { exact: true }).waitFor({ state: 'hidden' })
  await snap(p, 'shared')
  await go(p, '/groups/' + team)
  await p.getByText('群聊摘要', { exact: true }).waitFor()
  await snap(p, 'team')
  await button(p, '发送').first().waitFor()
  await p.locator('input[placeholder="说点什么…"]').fill('明天早上八点集合')
  await button(p, '发送').first().click()
  await p.getByText('明天早上八点集合', { exact: true }).waitFor()
  await p.getByRole('link', { name: '群聊摘要' }).click()
  await button(p, '开始整理').click()
  await p
    .locator('.talk')
    .getByText(/八点集合/)
    .waitFor()
  assert.equal((await b.call('/assistant')).used, 0)
  console.log('PASS on-site group digest without external provider')
  const memory = (await board(a)).find((r) => r.kind === 'memory')
  const photo = '/media/' + memory.photo.split(':')[1]
  await a.call(photo)
  await c.call(photo, 'GET', undefined, 404)
  await c.call(space, 'GET', undefined, 403)
  await act(b, 'review', { target: a.id, score: 5, text: '守时' })
  const review = (await a.call(space)).reviews[0]
  await act(a, 'appeal', { id: review.id, text: '测试申诉' })
  await act(a, 'transfer', { target: b.id })
  const offer = (await board(b)).find((x) => x.kind === 'transfer')
  await act(b, 'accept', { id: offer.id })
  owner = b
  await act(a, 'notice', { text: '旧组长' }, 403)
  assert.equal((await b.call('/workspace')).trips.length, 0)
  await a.call(group + 'leave', 'POST', {})
  await a.call(photo, 'GET', undefined, 404)
  await a.call(space, 'GET', undefined, 403)
  await act(b, 'disband', {})
  owner = null
  await b.call(space, 'GET', undefined, 403)
  assert.deepEqual(errors, [])
  console.log('PASS shared media, reviews, appeal, transfer acceptance, unlink and disband')
} catch (e) {
  console.log(
    errors,
    p?.url(),
    await p
      ?.locator('body')
      .innerText()
      .then((s) => s.slice(-440)),
  )
  throw e
} finally {
  await browser.close()
  if (owner) await act(owner, 'disband', {}).catch(() => {})
}
