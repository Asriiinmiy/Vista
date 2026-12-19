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
const guest = async () => (await (await fetch(api + '/explore')).json()).find((p) => p.id === id)
const visible = async () => (await b.call('/workspace')).posts.find((p) => p.id === id)
const audience = (audience) => a.call('/posts/' + id + '/visibility', 'PUT', { audience })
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
  await a.call('/posts', 'POST', {
    id,
    kind: '笔记',
    theme: '人文',
    tags: ['北岸'],
    images: ['lake'],
    title: '湖畔，等天光',
    body: '在湖畔慢慢走。',
    place: 'lake',
  })
  assert.ok(await visible())
  assert.ok(!(await guest()))
  await audience('followers')
  assert.ok(!(await visible()))
  await b.call('/posts/' + id + '/comments', 'POST', { id: randomUUID(), text: 'comment' }, 404)
  await b.call('/following/' + a.id + '?active=true', 'PUT')
  assert.ok(await visible())
  await audience('personal')
  assert.ok(!(await visible()))
  p = await page(a, 390)
  await go(p, '/notes/' + id)
  await button(p, '作品选项').click()
  await choose(p, '谁可以看', '所有人，含未登录游客')
  await button(p, '保存可见范围').click()
  await p.locator('dialog').waitFor({ state: 'hidden' })
  const row = await guest()
  assert.ok(row)
  assert.ok(!('comments' in row || 'author' in row))
  console.log('PASS members, followers, private, public, restricted comments')
  p = await page(null, 390)
  await go(p, '/explore')
  await p.getByText('湖畔，等天光', { exact: true }).waitFor()
  await snap(p, 'guest')
  p = await page(b, 360)
  await go(p, '/discover')
  await snap(p, 'live')
  await button(p, '浏览顺序').click()
  await button(p, '同城').click()
  await button(p, '查看同城').click()
  await button(p, '搜索').click()
  await p.locator('dialog [type=search]').fill('#北岸')
  await p.locator('dialog a[href="/notes/' + id + '"]').click()
  await button(p, '作品选项').click()
  await p.getByLabel('收藏夹名称').fill('想去的湖')
  await button(p, '创建收藏夹').click()
  await button(p, '想去的湖').click()
  await p.locator('dialog [aria-pressed=true]').first().waitFor()
  await snap(p, 'organize')
  await p.getByPlaceholder(/说明具体问题/).fill('联调检查')
  await button(p, '提交举报').click()
  await p.locator('dialog').waitFor({ state: 'hidden' })
  await go(p, '/me')
  await choose(p, '选择收藏夹', '想去的湖')
  await p.locator('.post a[href="/notes/' + id + '"]').waitFor()
  await button(p, '浏览历史').click()
  await p.locator('dialog a[href="/notes/' + id + '"]').waitFor()
  await button(p, '关闭').click()
  await p.getByText('用收藏规划').click()
  await p.getByText(/收藏夹 · 相同地点/).waitFor()
  const library = await b.call('/library')
  assert.ok(library.history.some((h) => h.kind === 'search' && h.term === '#北岸'))
  assert.equal(library.folders[0].posts[0], id)
  await a.call('/folders/' + library.folders[0].id, 'DELETE', undefined, 403)
  assert.deepEqual(errors, [])
  console.log('PASS guest, city, search, folders, history, report, trip preview')
} catch (e) {
  console.log(
    errors,
    p?.url(),
    await p
      ?.locator('body')
      .innerText()
      .then((s) => s.slice(-430)),
  )
  throw e
} finally {
  await browser.close()
  await a.call('/publications/' + id, 'DELETE')
}
