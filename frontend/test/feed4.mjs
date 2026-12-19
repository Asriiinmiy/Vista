import { chromium } from 'playwright-core'
import { randomBytes, randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { choose } from './controls.mjs'
const base = 'http://127.0.0.1:5173'
const api = base + '/api/v1'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
import { mkdirSync } from 'node:fs'
mkdirSync('../docs/ui/review4-check', { recursive: true })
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
    path: '../docs/ui/review4-check/' + name + '-' + p.viewportSize().width + '.png',
  })
}

const ids = []
const visible = async (user) => (await user.call('/workspace')).posts.filter((n) => ids.includes(n.id))
const seen = async (user) => (await visible(user)).filter((n) => n.seen).map((n) => n.id)
try {
  for (let i = 0; i < 7; i++) {
    const id = randomUUID(),
      trip = i >= 4
    await a.call('/posts', 'POST', {
      id,
      title: '望野测试 · ' + (trip ? '沿湖徒步' : '白堤日落') + i,
      body: '合成测试分享',
      place: 'hz-bridge',
      theme: '摄影',
      tags: ['看日落'],
      kind: trip ? '行程' : '笔记',
      images: ['lake'],
      ...(trip ? { stages: [['hz-bridge', 'hz-moon']] } : {}),
    })
    ids.push(id)
  }
  const endpoint = '/discovery/seen'
  const anonymous = await fetch(api + '/me' + endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify([ids[0]]),
  })
  assert([401, 403].includes(anonymous.status))
  await b.call(endpoint, 'POST', [ids[0], ids[0]])
  await b.call(endpoint, 'POST', [ids[0]])
  assert.deepEqual(await seen(b), [ids[0]])
  assert.deepEqual(await seen(a), [])
  const p = await page(b, 390)
  const cards = p.locator('.community [data-post-id]')
  const card = (id) => p.locator('.community [data-post-id="' + id + '"]')
  await go(p, '/discover')
  await cards.first().waitFor()
  assert.equal(await card(ids[0]).count(), 0)
  await p.waitForTimeout(1200)
  const target = ids.at(-1)
  await card(target).evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await p.waitForTimeout(1250)
  assert((await seen(b)).includes(target))
  await card(target).first().waitFor()
  await p.route('**/me/workspace', (route) =>
    route.fulfill({ status: 503, body: 'temporarily unavailable' }),
  )
  await button(p, '发现').click()
  await button(p, '重新连接').waitFor()
  assert.equal(await card(target).count(), 1)
  await p.unroute('**/me/workspace')
  await button(p, '重新连接').click()
  await card(target).waitFor({ state: 'detached' })
  console.log('PASS refresh failure holds the batch, retry pulls unread')
  await cards.first().waitFor()
  const second = await page(b, 1440)
  await go(second, '/discover')
  await second.locator('.community .post').first().waitFor()
  assert.equal(await second.locator('[data-post-id="' + target + '"]').count(), 0)
  assert.deepEqual(await seen(a), [])
  console.log('PASS private per-account impressions, idempotent writes, refresh, fresh browser')
  await go(p, '/places/hz-bridge')
  const notes = p.locator('.relatedPreview').filter({ hasText: '相关笔记' })
  assert.equal(await notes.locator('article.post').count(), 2)
  await notes.scrollIntoViewIfNeeded()
  await snap(p, 'preview')
  await notes.getByRole('link', { name: '查看全部笔记' }).click()
  await p.locator('.relatedPage .post').first().waitFor()
  await choose(p, '作品排序', '最新')
  await p.getByLabel('搜索相关分享').fill('望野测试 · 白堤日落')
  await p.waitForTimeout(350)
  assert.equal(await p.locator('.relatedPage .post').count(), 4)
  await snap(p, 'notes')
  await p.locator('.relatedPage article.post a').first().click()
  await p.waitForURL('**/notes/*')
  await p.goBack()
  await p.locator('.relatedPage .post').first().waitFor()
  assert.equal(await p.getByLabel('搜索相关分享').inputValue(), '望野测试 · 白堤日落')
  await button(p, '清空搜索').click()
  await p.locator('.groupBar button').filter({ hasText: '行程' }).click()
  await choose(p, '作品排序', '评论最多')
  await p.getByLabel('搜索相关分享').fill('望野测试 · 沿湖徒步')
  await p.waitForTimeout(380)
  assert.equal(await p.locator('.relatedPage .post').count(), 3)
  await snap(p, 'itineraries')
  await p.setViewportSize({ width: 1440, height: 900 })
  await snap(p, 'itineraries')
  await p.getByLabel('搜索相关分享').fill('未命中的搜索')
  await p.getByText('没有找到相关分享').waitFor()
  const before = (await seen(b)).includes(ids[1])
  await a.call('/posts/' + ids[1] + '/visibility', 'PUT', { audience: 'personal' })
  assert(!(await visible(b)).some((n) => n.id === ids[1]))
  await b.call(endpoint, 'POST', [ids[1]])
  await a.call('/posts/' + ids[1] + '/visibility', 'PUT', { audience: 'public' })
  assert.equal((await seen(b)).includes(ids[1]), before)
  assert.deepEqual(errors, [])
  console.log(
    'PASS related note/trip previews, filters, search, back, empty state and private visibility',
  )
} finally {
  for (const id of ids) await a.call('/publications/' + id, 'DELETE')
  await browser.close()
}
