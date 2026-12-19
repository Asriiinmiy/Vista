import { chromium } from 'playwright-core'
import { randomBytes } from 'node:crypto'
import assert from 'node:assert/strict'
import { accept } from './controls.mjs'
const base = 'http://127.0.0.1:5173'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
const username = 'visitor_' + randomBytes(4).toString('hex')
const password = randomBytes(13).toString('hex')
const next = randomBytes(13).toString('hex')
const open = async (width = 390) => {
  const p = await browser.newPage({ viewport: { width, height: 844 }, locale: 'zh-CN' })
  p.setDefaultTimeout(12000)
  p.on('pageerror', (e) => console.log(e.message))
  await p.goto(base + '/settings/account')
  return p
}
const btn = (p, name) => p.getByRole('button', { name, exact: true })
const field = (p, name) => p.getByLabel(name, { exact: true })
async function login(p, create = false, pw = password) {
  if (create) await btn(p, '创建账号').click()
  await field(p, '用户名').fill(username)
  await field(p, '密码').fill(pw)
  await btn(p, create ? '注册并登录' : '登录').click()
  await p.getByText('当前会话').waitFor()
  return p.evaluate(() => sessionStorage.getItem('Vista:access'))
}
const status = async (token, path = '/me', data) =>
  (
    await fetch(base + '/api/v1' + path, {
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      method: data ? 'POST' : 'GET',
      body: JSON.stringify(data),
    })
  ).status
let p
try {
  p = await open()
  const token1 = await login(p, true)
  const q = await open(1440)
  const token2 = await login(q)
  await btn(q, '退出设备').waitFor()
  await q.screenshot({ path: '../docs/ui/connected/devices-1440.png' })
  await btn(q, '退出设备').click()
  await accept(q)
  await btn(q, '退出设备').waitFor({ state: 'hidden' })
  assert.equal(await status(token1), 401)
  assert.equal(await status(token2), 200)
  console.log('PASS concurrent sessions, device revoke across browsers')
  await btn(q, '账号恢复码').click()
  await field(q, '当前密码').fill(password)
  await btn(q, '生成恢复码').click()
  const code = await q.locator('output.code').innerText()
  assert.equal(code.length, 44)
  await btn(q, '我已保存').click()
  p = await open(360)
  await btn(p, '忘记密码').click()
  await p.screenshot({ path: '../docs/ui/connected/recover-360.png' })
  await field(p, '用户名').fill(username)
  await field(p, '恢复码').fill(code)
  await field(p, '新密码').fill(next)
  await btn(p, '重置密码').click()
  await p.getByText(/密码已重置/).waitFor()
  assert.equal(await status(token2), 401)
  assert.equal(await status(token2, '/auth/recover', { username, code, password }), 401)
  const token3 = await login(p, false, next)
  await p.screenshot({ path: '../docs/ui/connected/security-360.png' })
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 360)
  assert.equal(await status(token3, '/me/password', { current: next, password }), 200)
  assert.equal(await status(token3), 401)
  console.log('PASS single-use recovery, reset and password-change revocation')
  p = await open()
  const last = await login(p)
  await btn(p, '注销账号').click()
  await field(p, '当前密码').fill(password)
  await p.locator('dialog').getByRole('button', { name: '注销账号' }).click()
  await accept(p)
  await p.getByText('账号已注销。').waitFor()
  assert.equal(await status(last), 401)
  assert.equal(await status(last, '/auth/login', { username, password }), 401)
  console.log('PASS confirmed closure and rejection of old sessions')
} catch (e) {
  console.log(
    await p
      .locator('body')
      .innerText()
      .then((s) => s.replace(/[A-F0-9]{8}(-[A-F0-9]{8}){4}/g, '***').slice(-220)),
  )
  throw e
} finally {
  await browser.close()
}
