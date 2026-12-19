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
const a = await member()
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
      (process.env.VISTA_ROAD_DIR || 'review5') +
      '/' +
      name +
      '-' +
      p.viewportSize().width +
      '.png',
  })
}

// Only the OSRM and AMap providers are intercepted. User, trip and CAS persistence use local MySQL.
let p
try {
  p = await page(a, 390)
  let web = false
  await p.route('**/transport/amap/status', (r) => r.fulfill({ json: { available: web } }))
  await p.route('**/transport/amap?*', (r) => {
    const mode = new URL(r.request().url()).searchParams.get('mode')
    const metro = mode === '地铁'
    return r.fulfill({
      json: {
        routes: [
          {
            meters: metro ? 7500 : 10500,
            minutes: metro ? 11 : 22,
            points: [
              [120.15, 30.26],
              [120.14, 30.25],
            ],
            details: metro ? ['试验甲站 → 试验乙站', '换乘试验线'] : ['试验路'],
            fare: metro ? 4 : undefined,
            taxiFare: mode === '驾车' ? 28 : undefined,
            tolls: mode === '驾车' ? 2 : undefined,
          },
        ],
      },
    })
  })
  await p.route('https://routing.openstreetmap.de/**', (r) => {
    const url = r.request().url()
    const mode = url.includes('routed-car') ? 'car' : url.includes('routed-bike') ? 'bike' : 'walk'
    const minutes = { car: 7, bike: 12, walk: 20 }[mode]
    return r.fulfill({
      json: {
        code: 'Ok',
        waypoints: [{ distance: 30 }, { distance: 10 }],
        routes: [
          {
            distance: mode === 'car' ? 5000 : 1900,
            duration: minutes * 60,
            geometry: {
              coordinates: [
                [120.15, 30.26],
                [120.14, 30.25],
              ],
            },
          },
        ],
      },
    })
  })
  await go(p, '/trips')
  await p.locator('.sampleWalk summary').click()
  await button(p, '创建西湖示例行程').click()
  await p.locator('.routePill').click()
  await p.locator('.legSummary').first().click()
  await button(p, '比较交通方式').click()
  const mode = (name) => p.locator('.option').filter({ hasText: name }).first()
  await mode('打车').waitFor({ timeout: 22000 })
  assert.match(await mode('打车').innerText(), /¥18/)
  assert.match(await mode('打车').innerText(), /12 分钟/)
  assert.match(await mode('驾车').innerText(), /¥3/)
  await button(p, '估算参数').click()
  await p.getByLabel('等车（分钟）').fill('0')
  await p.getByLabel('每公里能耗（元）').fill('0.8')
  assert.match(await mode('驾车').innerText(), /¥4/)
  assert.match(await mode('打车').innerText(), /7 分钟/)
  await p.locator('.meter summary').click()
  for (const [label, val] of [
    ['起步价（元）', '10'],
    ['起步公里', '2'],
    ['每公里（元）', '3'],
  ])
    await p.getByLabel(label, { exact: true }).fill(val)
  assert.match(await mode('打车').innerText(), /¥19/)
  await button(p, '清空自定义费率').click()
  assert.match(await mode('打车').innerText(), /¥18/)
  await button(p, '估算参数').click()
  await mode('打车').click()
  await p
    .getByText(/杭州市区日间巡游出租车/)
    .first()
    .waitFor()
  for (const width of [320, 390, 768, 1024, 1366, 1440, 1920, 2560]) {
    await p.setViewportSize({ width, height: width <= 768 ? 844 : 980 })
    await mode('驾车').evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await snap(p, 'fixture-comparison')
    assert.deepEqual(
      await p
        .locator('dialog,.journeyMap,.options,.option')
        .evaluateAll((list) =>
          list.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.className),
        ),
      [],
    )
  }
  await p.setViewportSize({ width: 390, height: 844 })
  async function save() {
    await button(p, '保存路线设置').click()
    await button(p, '保存路线设置').waitFor({ state: 'hidden' })
    return (await a.call('/workspace')).trips[0]
  }
  const original = await save()
  assert.equal(original.items[1].transfer.mode, '打车')
  await choose(p, '交通方式', '地铁')
  await p.locator('.metroTiming summary').click()
  for (const [label, v] of [
    ['两端步行', '6'],
    ['候车', '3'],
    ['乘车', '13'],
    ['换乘', '0'],
  ])
    await p.getByLabel(label, { exact: true }).fill(v)
  await button(p, '使用 22 分钟').click()
  const manual = await save()
  assert.equal(manual.items[1].transfer.mode, '地铁')
  assert.equal(manual.items[1].transfer.minutes, 22)
  web = true
  await p.reload()
  await p.locator('.routePill').click()
  await button(p, '高德路线').click()
  await button(p, '规划全天交通').click()
  await p.locator('.dayPreview strong').waitFor()
  assert.equal((await a.call('/workspace')).trips[0].version, manual.version)
  await button(p, '省钱').click()
  assert.match(await p.locator('.dayPreview').innerText(), /地铁 22 分钟/)
  await button(p, '应用方案').click()
  assert.equal((await a.call('/workspace')).trips[0].version, manual.version)
  await save()
  if (!(await p.locator('.legEdit').count())) await p.locator('.legSummary').first().click()
  await button(p, '比较交通方式').click()
  await mode('地铁').waitFor()
  assert.match(await mode('地铁').innerText(), /试验甲站/)
  assert.match(await mode('地铁').innerText(), /¥4/)
  assert.match(await mode('打车').innerText(), /¥28/)
  assert.match(await mode('驾车').innerText(), /¥8.3/)
  await mode('地铁').click()
  assert.equal(await p.locator('.routeCanvas polyline').count(), 0)
  const last = await save()
  assert.equal(last.items[1].transfer.mode, '地铁')
  assert.equal(last.items[1].transfer.minutes, undefined)
  assert.deepEqual(
    last.items.map((i) => i.start),
    original.items.map((i) => i.start),
  )
  await button(p, '开放路网').click()
  assert.equal(await p.locator('.option').count(), 0)
  assert.deepEqual(errors, [])
  console.log(
    'PASS transport fixture pricing, 8 viewports, preview, manual & automatic metro, taxi, GCJ separation and real MySQL save',
  )
} catch (e) {
  if (p)
    console.log(
      await p
        .locator('body')
        .innerText()
        .then((s) => s.slice(-1200)),
    )
  throw e
} finally {
  await browser.close()
}
