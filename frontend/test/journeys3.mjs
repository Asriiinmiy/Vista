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
  const username = 'visitor_' + randomBytes(4).toString('hex')
  const r = await fetch(api + '/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username,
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
  return { call, token, id: data.id, username }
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
    path: '../docs/ui/review3-check/' + name + '-' + p.viewportSize().width + '.png',
  })
}

try {
  const owner = await page(a, 1440),
    friend = await page(b, 390)
  await owner.context().grantPermissions(['geolocation'])
  await owner.context().setGeolocation({ latitude: 30.2604, longitude: 120.1425, accuracy: 10 })
  await go(owner, '/places/hz-bridge')
  await button(owner, '我在现场').click()
  await owner.locator('dialog textarea').fill('合成数据 · 观测验证')
  await button(owner, '核验本次位置').click()
  await owner.getByText(/已在附近/).waitFor()
  await snap(owner, 'nearby')
  await button(owner, '发布近况').click()
  await owner.waitForURL('**/places/hz-bridge?posted=*')
  await go(owner, '/trips')
  await button(owner, '新建行程').click()
  await button(owner, '2026-12-28').click()
  await button(owner, '2027-01-01').click()
  await owner.getByText(/5 天 4 夜/).waitFor()
  await button(owner, '开始规划').click()
  await owner.locator('.planner').waitFor()
  const trip = owner.url().split('/trips/')[1].split('?')[0]
  await owner.locator('.picker .placeChoice').first().waitFor()
  await owner.locator('.picker .icon[aria-label^=选择]').first().click()
  await owner.locator('.nodeTitle').first().waitFor()
  await button(owner, '撤销').click()
  await owner.getByText('第一站去哪儿？').waitFor()
  await button(owner, '同行成员').click()
  await owner.getByLabel('搜索朋友').fill(b.username)
  await button(owner, '搜索').click()
  await owner.getByText('一起规划', { exact: true }).first().waitFor()
  await snap(owner, 'invite')
  await button(owner, '邀请').click()
  await owner.locator('[data-confirm]').click()
  await owner.getByText('待接受', { exact: true }).waitFor()
  await owner.keyboard.press('Escape')
  await go(friend, '/inbox')
  await button(friend, '接受邀请').waitFor()
  await snap(friend, 'invite')
  await button(friend, '接受邀请').click()
  await button(friend, '接受邀请').waitFor({ state: 'hidden' })
  await go(friend, '/trips/' + trip)
  await friend.locator('.picker .icon[aria-label^=选择]').first().click()
  await friend.locator('.nodeTitle').waitFor()
  await owner.locator('.nodeTitle').first().waitFor()
  await snap(owner, 'shared')
  await snap(friend, 'shared')
  await owner.locator('.nodeTitle').first().click()
  await button(owner, '编辑安排').click()
  const input = owner.getByPlaceholder('输入名称', { exact: true })
  await input.fill('未保存的旅行草稿')
  const live = async () => (await b.call('/workspace')).trips.find((t) => t.id === trip)
  const other = await live()
  const replacement = other.items[0].place === 'hz-bridge' ? 'hz-westlake' : 'hz-bridge'
  other.items[0].place = replacement
  const version = other.version++
  await b.call('/trips/' + trip + '?version=' + version, 'PUT', other)
  await button(owner, '保留草稿，改为新增').waitFor()
  assert.equal(await input.inputValue(), '未保存的旅行草稿')
  await snap(owner, 'conflict')
  await button(owner, '保留草稿，改为新增').click()
  await button(owner, '保存安排').click()
  await owner.locator('.nodeTitle').nth(1).waitFor()
  const result = (await a.call('/workspace')).trips.find((t) => t.id === trip)
  assert.equal(result.items.length, 2)
  assert(result.items.some((i) => i.place === replacement))
  assert(result.items.some((i) => i.name === '未保存的旅行草稿'))
  console.log('PASS conflict keeps both versions')
  console.log('PASS geo+cross year+undo+invite+live guest added stop', errors)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
