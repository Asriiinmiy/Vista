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
let p, notice
const op = (who, action, target, args = {}, status = 200) =>
  who.call('/ops/' + action, 'POST', { id: target, reason: '本地联调', ...args }, status)
try {
  for (const user of [a, b, c]) assert.match(user.id, /^[a-f0-9-]{36}$/)
  await c.call('/ops', 'GET', undefined, 403)
  await op(c, 'admin', b.id, {}, 403)
  assert.match(a.username, /^visitor_[a-f0-9]{8}$/)
  execFileSync(
    'powershell.exe',
    ['-NoProfile', '-File', '../database/grant-local-admin.ps1', '-Username', a.username],
    { windowsHide: true },
  )
  await op(a, 'editor', b.id)
  await op(b, 'admin', c.id, {}, 403)
  assert.equal((await b.call('/ops')).people, undefined)
  await op(a, 'limit', c.id, { daily: 4 })
  const info = await a.call('/ops')
  assert.equal(info.people.find((x) => x.id === c.id).daily, 4)
  assert.equal(
    info.people.some((x) => x.password_hash || x.bio),
    false,
  )
  await c.call('/posts', 'POST', {
    id: post,
    kind: '笔记',
    theme: '人文',
    tags: [],
    images: ['town'],
    title: '清晨，在古城散步',
    body: '沿着小河走到石桥，街边的店铺刚刚开门。',
    place: 'town',
  })
  await b.call('/posts/' + post + '/report', 'POST', { reason: '请核实图文来源' })
  p = await page(a, 1440)
  await go(p, '/ops')
  const row = p.locator('article').filter({ hasText: '清晨，在古城散步' })
  await row.first().waitFor()
  await snap(p, 'ops')
  await p.setViewportSize({ width: 360, height: 780 })
  await snap(p, 'ops')
  await button(row.first(), '下架').click()
  await p.locator('dialog textarea').fill('请说明作者授权情况')
  await button(p, '确认下架').click()
  await p.locator('dialog').waitFor({ state: 'hidden' })
  assert.equal((await c.call('/cases'))[0].id, post)
  await c.call('/cases/' + post, 'POST', { text: '均为本人拍摄' })
  await op(b, 'reinstate', post)
  assert.equal((await c.call('/cases')).length, 0)
  await op(
    b,
    'publish',
    '',
    { place: 'sea', days: 1, source: 'javascript:void(0)', message: '无效来源' },
    400,
  )
  const message = '联调公告 ' + randomUUID()
  await op(b, 'publish', '', { place: 'sea', days: 1, source: 'https://example.org/', message })
  notice = (await c.call('/bulletins')).find((x) => x.message === message).id
  await op(a, 'revoke', notice)
  notice = ''
  await op(a, 'freeze', c.id)
  await c.call('/workspace', 'GET', undefined, 401)
  await op(a, 'restore', c.id)
  await c.call('/workspace', 'GET', undefined, 401)
  await op(a, 'member', b.id)
  await b.call('/ops', 'GET', undefined, 403)
  assert.ok((await a.call('/ops')).logs.find((l) => l.target === post && l.operation === 'reinstate'))
  assert.deepEqual(errors, [])
  console.log(
    'PASS role isolation, limits, review, appeal, reinstatement, notice validation and withdrawal, suspension, session revocation, logging',
  )
} catch (e) {
  console.log(
    errors,
    await p
      ?.locator('body')
      .innerText()
      .then((s) => s.slice(0, 330)),
  )
  throw e
} finally {
  if (notice) await op(a, 'revoke', notice).catch(() => {})
  await browser.close()
  staff(
    "UPDATE publication SET withdrawn=TRUE WHERE id='" +
      post +
      "' AND author='" +
      c.id +
      "'; DELETE FROM staff WHERE actor IN ('" +
      a.id +
      "','" +
      b.id +
      "','" +
      c.id +
      "')",
  )
}
