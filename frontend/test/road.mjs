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
  await p.screenshot({
    path:
      '../docs/ui/' +
      (process.env.VISTA_ROAD_DIR || 'review3-online') +
      '/' +
      name +
      '-' +
      p.viewportSize().width +
      '.png',
  })
}

let p
try {
  p = await page(a, 1920)
  await p.setViewportSize({ width: 1920, height: 1080 })
  await go(p, '/trips')
  await p.locator('.sampleWalk summary').click()
  await button(p, '创建西湖示例行程').click()
  await p.locator('.routePill').click()
  await button(p, '计算道路路线').click()
  p.on('requestfailed', (r) => {
    if (r.failure().errorText !== 'net::ERR_ABORTED')
      console.log('failed', new URL(r.url()).host, r.failure().errorText)
  })
  await p.locator('.routeCanvas .canvas polyline').first().waitFor({ state: 'attached', timeout: 34000 })
  await button(p, '重新查询').waitFor({ timeout: 32000 })
  await p.locator('.roadHint').first().waitFor()
  await p.getByRole('button', { name: /到达时天气/ }).click()
  await p
    .getByText(/降水概率/)
    .first()
    .waitFor({ timeout: 18000 })
  await button(p, '关闭').last().click()
  await snap(p, 'westlake')
  await p.locator('.routeCanvas svg g[style*="cursor"]').nth(1).click()
  await p.locator('.routePill').click()
  await button(p, '比较交通方式').click()
  await button(p, '重新查询').waitFor({ timeout: 45000 })
  for (const mode of ['步行', '骑行', '驾车', '打车'])
    assert.ok(await p.locator('.option').filter({ hasText: mode }).count(), mode)

  const first = (name) => p.locator('.option').filter({ hasText: name }).first()
  assert.match(await first('打车').innerText(), /¥/)
  assert.match(await first('驾车').innerText(), /¥/)
  await snap(p, 'alternatives')
  await p.setViewportSize({ width: 390, height: 844 })
  await first('打车').click()
  await first('打车').evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await snap(p, 'taxi')
  await button(p, '规划全天交通').click()
  await p.locator('.dayPreview strong').waitFor({ timeout: 60000 })
  await p.locator('.dayPreview').evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await snap(p, 'day')
  await button(p, '省钱').click()
  await snap(p, 'budget')
  await button(p, '收起预览').click()
  console.log('Live options', await p.locator('.option').allInnerTexts())
  await p.setViewportSize({ width: 1920, height: 1080 })
  await p.locator('.option').filter({ hasText: '骑行' }).first().click()
  await button(p, '保存路线设置').click()
  await button(p, '保存路线设置').waitFor({ state: 'hidden' })
  await p.reload()
  await p.locator('.routePill').click()
  await p.locator('.legSummary').filter({ hasText: '骑行' }).waitFor()
  await p.setViewportSize({ width: 390, height: 844 })
  await button(p, '计算道路路线').click()
  await button(p, '重新查询').waitFor({ timeout: 32000 })
  await p.locator('.journeyMap').evaluate((el) => el.scrollIntoView({ block: 'start' }))
  await snap(p, 'westlake')
  await button(p, '关闭').last().click()
  await snap(p, 'westlake')
  assert.deepEqual(errors, [])
  console.log('PASS live OSRM, mode comparison, map selection, CAS preferences and mobile layout')
} catch (e) {
  console.log(
    errors,
    await p
      .locator('main')
      .innerText()
      .then((t) => t.slice(-800)),
  )
  throw e
} finally {
  await browser.close()
}
