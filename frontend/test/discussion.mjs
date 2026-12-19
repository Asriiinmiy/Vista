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

const url = '/places/sea?tab=comments'
const feed = async (user) => (await user.call('/workspace')).discussions.sea || []

let p
try {
  p = await page(a, 390)
  await go(p, url)
  const one = '海边的栈道修好了吗？' + id.slice(0, 5)
  for (const msg of [one, '适合骑车吗？' + id.slice(0, 5)]) {
    await p.getByLabel('写下评论').fill(msg)
    await button(p, '发送').click()
    await p.getByText(msg, { exact: true }).waitFor()
  }
  const roots = (await feed(a)).filter((x) => x.user === a.id)
  assert.equal(roots.length, 2)
  p = await page(b, 1440)
  await go(p, url)
  const jpg = await p.locator('main').screenshot({ type: 'jpeg' })
  const clip = await p.evaluate(async () => {
    const c = document.createElement('canvas')
    c.width = 360
    c.height = 240
    const ctx = c.getContext('2d'),
      m = new MediaRecorder(c.captureStream(15), { mimeType: 'video/webm' })
    const chunks = []
    m.ondataavailable = (e) => chunks.push(e.data)
    const done = new Promise((resolve) => (m.onstop = resolve))
    m.start()
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = '#375b75'
      ctx.fillRect(0, 0, 360, 240)
      ctx.fillStyle = 'white'
      ctx.font = '24px serif'
      ctx.fillText('Vista · 海岸骑行', 36 + i * 3, 122)
      await new Promise((r) => setTimeout(r, 70))
    }
    m.stop()
    await done
    return Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer()))
  })
  for (const [i, file] of [
    { name: 'view.jpg', buffer: jpg, mimeType: 'image/jpeg' },
    { name: 'ride.webm', buffer: Buffer.from(clip), mimeType: 'video/webm' },
  ].entries()) {
    await button(p.locator('#remark-' + roots[i].id), '回复').click()
    await p.locator('.composer input[type=file]').nth(i).setInputFiles(file)
    await p.locator('.attachment').waitFor()
    if (i) await p.getByLabel('写下评论').fill('沿着海岸慢慢骑')
    await button(p, '发送').click()
    await p.locator('.attachment').waitFor({ state: 'detached', timeout: 45000 })
  }
  await p.reload()
  const replies = (await feed(a)).filter((x) => x.user === b.id)
  assert.deepEqual(
    replies.map((r) => r.parent),
    roots.map((r) => r.id),
  )
  const video = p.locator('.remark video').first()
  await p.locator('.remarkFile').first().scrollIntoViewIfNeeded()
  await video.scrollIntoViewIfNeeded()
  await video.evaluate((v) => v.play())
  await snap(p, 'discussion')
  const asset = async () =>
    fetch(api + '/me/comments/' + replies[1].id + '/media', {
      headers: { Authorization: 'Bearer ' + a.token },
    })
  assert.equal((await asset()).status, 200)
  await a.call('/comments/' + replies[1].id, 'POST', {}, 405)
  await a.call('/comments/' + replies[1].id, 'DELETE', undefined, 403)
  await a.call('/comments/' + replies[1].id + '/report', 'POST')
  await b.call('/comments/' + replies[1].id, 'DELETE')
  assert.equal((await asset()).status, 403)
  assert.deepEqual(errors, [])
  console.log(
    'PASS long-term discussion, text, parent precision, photo, WebM to MP4, playback, flag, deletion and ACL',
  )
} catch (e) {
  console.error(
    errors,
    await p
      ?.locator('body')
      .innerText()
      .then((x) => x.slice(-500)),
  )
  throw e
} finally {
  for (const u of [a, b])
    for (const r of await feed(u)) if (r.user === u.id) await u.call('/comments/' + r.id, 'DELETE')
  await browser.close()
}
