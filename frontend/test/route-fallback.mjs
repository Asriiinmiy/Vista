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

let p
try {
  p = await page(a, 390)
  await p.route('https://tile.openstreetmap.org/**', (r) => r.abort())
  await p.route('https://routing.openstreetmap.de/**', (r) => r.abort())
  await go(p, '/places')
  await button(p, '地图').click()
  const cluster = p.locator('.catalogMap g[aria-label^=放大附近]').first()
  await cluster.waitFor()
  await cluster.press('Enter')
  await p.locator('.catalogMap button[aria-label=查看全图]').click()
  await go(p, '/trips')
  await p.locator('.sampleWalk summary').click()
  await button(p, '创建西湖示例行程').click()
  await p.locator('.routePill').click()
  await button(p, '计算道路路线').click()
  await p.getByText('暂无可靠路线，可手填用时或重新查询').first().waitFor()
  await button(p, '重新查询').waitFor()
  assert.equal(await p.locator('.canvas polyline').count(), 0)
  await p.locator('.legSummary').first().click()
  await choose(p, '交通方式', '公交')
  await p.getByLabel('手填分钟').fill('20')
  await p.getByLabel('预留分钟').fill('5')
  await p.getByText(/平湖秋月 预计迟到 10 分钟/).waitFor()
  await button(p, '保存路线设置').click()
  await button(p, '保存路线设置').waitFor({ state: 'hidden' })
  await p.reload()
  await p.locator('.routePill').click()
  await p.getByText(/平湖秋月 预计迟到 10 分钟/).waitFor()
  await button(p, '关闭').last().click()
  await p.locator('.roadHint').filter({ hasText: '公交' }).waitFor()
  await snap(p, 'manual')
  const trip = (await a.call('/workspace')).trips[0]
  assert.equal(trip.items[1].transfer.minutes, 20)
  trip.items[1].transfer.minutes = -1
  await a.call('/trips/' + trip.id + '?version=' + trip.version, 'PUT', trip, 400)
  await b.call('/trips/' + trip.id + '?version=' + trip.version, 'PUT', trip, 403)
  assert.deepEqual(errors, [])
  console.log(
    'PASS cluster, offline fallback, manual transit, buffer, conflict and persistence, timeline sync, invalid transfer and owner ACL',
  )
} catch (e) {
  console.log(
    errors,
    await p
      .locator('main')
      .innerText()
      .then((t) => t.slice(-490)),
  )
  throw e
} finally {
  await browser.close()
}
