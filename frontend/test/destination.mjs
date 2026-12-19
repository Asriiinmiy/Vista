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
  await a.call('/destinations/hz-bridge/tracked', 'PUT', { active: true })
  await a.call('/destinations/hz-bridge/following', 'PUT', {
    active: true,
    starts: Date.now() + 3600000,
    ends: Date.now() + 86400000,
  })
  const future = randomUUID()
  await b.call('/observations', 'POST', {
    id: future,
    proof: (
      await b.call('/vicinity', 'POST', {
        place: 'hz-bridge',
        spot: 'hz-bridge-inside',
        lat: 30.2604,
        lng: 120.1425,
        accuracy: 8,
        taken: Date.now(),
      })
    ).proof,
    place: 'hz-bridge',
    spot: 'hz-bridge-inside',
    text: '限时测试',
    fields: {},
    images: [],
    observedAt: Date.now() - 5000,
  })
  assert.ok(!(await a.call('/workspace')).messages.some((m) => m.url?.includes(future)))
  await b.call('/publications/' + future, 'DELETE')
  await a.call('/destinations/hz-bridge/following', 'PUT', { active: true })
  await b.call('/observations', 'POST', {
    id,
    proof: (
      await b.call('/vicinity', 'POST', {
        place: 'hz-bridge',
        spot: 'hz-bridge-inside',
        lat: 30.2604,
        lng: 120.1425,
        accuracy: 8,
        taken: Date.now(),
      })
    ).proof,
    place: 'hz-bridge',
    spot: 'hz-bridge-inside',
    text: '海风很轻',
    fields: {},
    images: [],
    observedAt: Date.now() - 5000,
  })
  assert.ok((await a.call('/workspace')).messages.find((m) => m.url?.includes(id)))
  await a.call('/destinations/hz-bridge/following', 'PUT', { active: false })
  p = await page(a, 390)
  await p.route('https://api.open-meteo.com/**', (route) =>
    route.fulfill({
      json: {
        current: { temperature_2m: 24, precipitation: 1, wind_speed_10m: 9, time: '2026-12-14T14:30' },
      },
    }),
  )
  await go(p, '/places/hz-bridge')
  await button(p, '想去').click()
  await p.locator('button[aria-pressed=true]').filter({ hasText: '想去' }).waitFor()
  await button(p, '出行参考').click()
  await snap(p, 'guide')
  await button(p, '查询天气').click()
  await p.locator('dialog').getByText(/24 °C/).waitFor()
  await p.keyboard.press('Escape')
  await p
    .getByRole('button', { name: /评价实拍|条$/ })
    .filter({ has: p.locator('.lucide-star') })
    .first()
    .click()
  await button(p, '4 分').click()
  await p.locator('dialog textarea').fill('沿着海岸走到栈道尽头，等晚霞一点点落进海里。')
  await p.locator('dialog input[type=file]').setInputFiles('public/p/sea.webp')
  await p.locator('dialog .thumb').waitFor()
  await button(p, '发布评价').click()
  await p.locator('dialog').waitFor({ state: 'hidden' })
  const m = (await a.call('/destinations'))[0]
  assert.ok(m.visited && m.wanted && m.rating === 4)
  await b.call('/media/' + m.photo.split(':')[1])
  await go(p, '/places/hz-bridge')
  await p
    .getByRole('button', { name: /条$/ })
    .filter({ has: p.locator('.lucide-star') })
    .click()
  await p.locator('dialog article img').waitFor()
  await snap(p, 'ratings')
  await a.call('/destinations/hz-bridge/visited', 'PUT', { active: false }, 409)
  await a.call('/destinations/hz-bridge/rate', 'PUT', { rating: 0, photo: '' })
  await b.call('/media/' + m.photo.split(':')[1], 'GET', undefined, 404)
  assert.deepEqual(errors, [])
  console.log(
    'PASS subscription, travel guide, weather fixture, visited, rating, shared photo access and removal',
  )
} catch (e) {
  console.log(
    errors,
    await p
      ?.locator('body')
      .innerText()
      .then((s) => s.slice(0, 420)),
  )
  throw e
} finally {
  await a.call('/destinations/hz-bridge/rate', 'PUT', { rating: 0, photo: '' }).catch(() => {})
  await b.call('/publications/' + id, 'DELETE').catch(() => {})
  await browser.close()
}
