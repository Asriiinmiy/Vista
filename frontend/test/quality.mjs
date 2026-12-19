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
  const paths = [
    '/discover',
    '/places',
    '/places/sea',
    '/mates',
    '/trips',
    '/journals',
    '/journals/loose',
    '/footprints',
    '/assistant',
    '/assistant/chat',
    '/me',
    '/settings',
    '/settings/privacy',
    '/settings/interests',
    '/settings/account',
    '/inbox',
    '/conversations',
    '/ops',
  ]
  p = await page(a, 390)
  p.setDefaultTimeout(22000)
  for (const path of paths) {
    await go(p, path)
    await p.waitForTimeout(200)
    await p.evaluate(() => document.fonts.ready)
    for (const width of [320, 360, 390, 768, 1024, 1440]) {
      await p.setViewportSize({ width, height: width < 500 ? 812 : 900 })
      await p.waitForTimeout(110)
      const metrics = await p.evaluate(() => [
        document.documentElement.scrollWidth,
        document.querySelector('main').innerText.length,
        document.querySelector('main').getBoundingClientRect().width,
      ])
      if (metrics[0] > width || !metrics[1] || metrics[2] < width * 0.6)
        errors.push([path, width, ...metrics])
      if (
        (width === 360 || width === 1440) &&
        ['/places/sea', '/me', '/assistant/chat', '/settings/privacy'].includes(path)
      )
        await snap(p, 'check-' + path.replaceAll('/', '-').slice(1))
    }
  }
  console.log('LAYOUT', paths.length, 'routes x 6 widths', errors)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
