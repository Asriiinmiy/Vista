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
  return { call, token, id: data.id, username: data.username }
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

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
const c = await member(),
  post = randomUUID()
function staff(sql) {
  const env = {
    ...process.env,
    MYSQL_PWD: readFileSync('../.tools/vista-local/application-local.properties', 'utf8')
      .split(/\r?\n/)[0]
      .split('=')
      .slice(1)
      .join('='),
  }
  return execFileSync(
    'C:/Program Files/MySQL/MySQL Server 8.0/bin/mysql.exe',
    [
      '--no-defaults',
      '--host=127.0.0.1',
      '--port=3307',
      '--user=vista_app',
      '--batch',
      'vista',
      '-e',
      sql,
    ],
    { env, windowsHide: true },
  )
}

const root = randomUUID(),
  reply = randomUUID(),
  moment = randomUUID(),
  atMoment = randomUUID()
const picture = await (await fetch(base + '/p/sea.webp')).arrayBuffer()
const p = await page(a, 390)
const media = async (user, id, expected, ops = false) => {
  const r = await fetch(api + '/me/comments/' + id + '/media' + (ops ? '?review=true' : ''), {
    headers: user ? { Authorization: 'Bearer ' + user.token } : {},
  })
  assert.equal(r.status, expected)
  if (expected === 200) assert.equal(r.headers.get('content-type'), 'image/jpeg')
}
async function send(user, path, data, file, status = 200) {
  const body = new FormData()
  body.append('body', new Blob([JSON.stringify(data)], { type: 'application/json' }))
  body.append('file', file, 'x')
  const r = await fetch(api + '/me/discussion/' + path, {
    headers: { Authorization: 'Bearer ' + user.token },
    method: 'POST',
    body,
  })
  assert.equal(r.status, status, path)
}
try {
  await go(p, '/places/sea')
  const photo = new Blob(
    [await p.locator('.landscape .gallery:not(.zoomView)').screenshot({ type: 'jpeg' })],
    {
      type: 'image/jpeg',
    },
  )
  await a.call('/posts', 'POST', {
    id: post,
    title: '海岸线',
    theme: '摄影',
    body: '海边',
    kind: '笔记',
    images: ['sea'],
    place: 'sea',
    tags: [],
  })
  const path = 'post/' + post
  await send(a, path, { id: root, text: '日落' }, photo)
  await send(b, path, { parent: root, id: reply, text: '' }, photo)
  await send(b, path, { parent: root, id: reply, text: '' }, photo)
  assert.equal((await a.call('/workspace')).posts.find((n) => n.id === post).comments.length, 2)
  await send(b, 'place/sea', { parent: root, id: randomUUID(), text: '跨主题' }, photo, 400)
  await send(
    b,
    path,
    { id: randomUUID(), text: '无效附件' },
    new Blob([picture], { type: 'video/mp4' }),
    400,
  )
  await media(null, reply, 401)
  await media(c, reply, 200)
  await a.call('/posts/' + post + '/visibility', 'PUT', { audience: 'followers' })
  await media(c, reply, 403)
  await media(b, reply, 403)
  await b.call('/following/' + a.id + '?active=true', 'PUT')
  await media(b, root, 200)
  await b.call('/documents/settings?revision=0', 'PUT', { blocked: [a.id] })
  await media(b, root, 403)
  await media(a, reply, 403)
  await b.call('/documents/settings?revision=1', 'PUT', { blocked: [] })
  await a.call('/comments/' + reply + '/report', 'POST')
  await media(c, reply, 403, true)
  assert.match(c.id, /^[a-f0-9-]{36}$/)
  staff("INSERT INTO staff(actor,level_name) VALUES('" + c.id + "','editor')")
  await media(c, reply, 200, true)
  assert.ok((await c.call('/ops')).comments.some((r) => r.id === reply))
  await c.call('/comments/' + reply, 'DELETE')
  await media(a, reply, 403)
  await a.call('/publications/' + post, 'DELETE')
  await media(a, root, 403)
  await a.call('/observations', 'POST', {
    id: moment,
    proof: (
      await a.call('/vicinity', 'POST', {
        place: 'hz-bridge',
        spot: '',
        lat: 30.2604,
        lng: 120.1425,
        accuracy: 10,
        taken: Date.now(),
      })
    ).proof,
    observedAt: Date.now() - 60000,
    place: 'hz-bridge',
    spot: '',
    fields: {},
    images: [],
    text: '现场记录',
  })
  await send(b, 'moment/' + moment, { id: atMoment, text: '海浪' }, photo)
  await media(c, atMoment, 200)
  staff(
    "UPDATE publication SET observed=observed-86400000 WHERE id='" +
      moment +
      "' AND author='" +
      a.id +
      "'",
  )
  await media(c, atMoment, 403)
  assert.ok(!(await c.call('/workspace')).observations.some((o) => o.id === moment))
  console.log(
    'PASS real multipart, idempotence, cross-parent, invalid media, guest, followers, bidirectional blocks, moderator, withdrawal, 24h expiry',
  )
} finally {
  await browser.close()
  staff(
    "DELETE FROM staff WHERE actor='" +
      c.id +
      "'; UPDATE publication SET withdrawn=TRUE WHERE id IN ('" +
      post +
      "','" +
      moment +
      "') AND author='" +
      a.id +
      "'",
  )
  for (const [actor, key] of [
    [a, root],
    [b, reply],
    [b, atMoment],
  ])
    await actor.call('/comments/' + key, 'DELETE').catch(() => {})
}
