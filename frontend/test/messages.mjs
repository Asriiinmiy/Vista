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
  p.setDefaultTimeout(30000)
  p.on('console', (m) => {
    if (['warning', 'error'].includes(m.type())) console.log(m.text().slice(0, 160))
  })
  p.on('response', (r) => {
    if (r.status() >= 400) console.log(r.url().split('?')[0], r.status())
  })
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
  const c = await member()
  await a.call('/posts', 'POST', {
    id,
    kind: '笔记',
    theme: '摄影',
    tags: [],
    images: ['snow'],
    title: '远山的颜色',
    body: '走在雪山下',
    place: 'snow',
  })
  p = await page(b, 390)
  await go(p, '/notes/' + id)
  await button(p, '提及').click()
  await p.getByRole('combobox', { name: '提到谁' }).click()
  await p.getByRole('option').last().click()
  await p.getByLabel('写下评论').fill('看见日照金山了')
  await p.getByLabel('写下评论').press('Enter')
  await p.getByText('看见日照金山了', { exact: true }).waitFor()
  assert.ok((await a.call('/workspace')).messages.some((m) => m.text.includes('提到了你')))
  await p.getByLabel('发私信').click()
  await p.getByText('实时更新', { exact: true }).waitFor()
  await p.getByLabel('私信内容').fill('求推荐山脚下的咖啡店')
  await button(p, '发送私信').click()
  await p.getByText('求推荐山脚下的咖啡店').waitFor()
  assert.equal((await c.call('/conversations/' + b.id)).messages.length, 0)
  const q = await page(a, 1440)
  await go(q, '/conversations')
  await q.getByText('求推荐山脚下的咖啡店').click()
  await q.getByText('实时更新', { exact: true }).waitFor()
  await q.getByLabel('私信内容').fill('试试镇上的白桦咖啡，靠窗就能看见雪山。')
  await button(q, '发送私信').click()
  await p.getByText(/试试镇上的白桦咖啡/).waitFor({ timeout: 4500 })
  await q.getByText(/已读/).first().waitFor({ timeout: 4500 })
  await snap(p, 'chat')
  await a.call('/documents/settings?revision=0', 'PUT', { blocked: [b.id] })
  await b.call('/conversations/' + a.id, 'POST', { id: randomUUID(), text: '测试' }, 403)
  assert.equal((await a.call('/conversations/' + b.id)).messages.length, 2)
  assert.deepEqual(errors, [])
  console.log('PASS mentions, WebSocket delivery, receipts, third account isolation, blocked contact')
} catch (e) {
  console.log(errors, p.url(), (await p.locator('body').innerText()).slice(-440))
  throw e
} finally {
  await browser.close()
  await a.call('/publications/' + id, 'DELETE')
}
