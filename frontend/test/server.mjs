import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
const base = process.env.BASE_URL || 'http://127.0.0.1:5173'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
const user = 'visitor_' + randomBytes(4).toString('hex')
const password = randomBytes(18).toString('hex')
const errors = []
let p
const open = async (width) => {
  p = await browser.newPage({
    viewport: { width, height: width === 390 ? 844 : 900 },
    hasTouch: width < 860,
    isMobile: width < 860,
    locale: 'zh-CN',
  })
  p.setDefaultTimeout(15000)
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) errors.push(m.text().slice(0, 190))
  })
}
const go = async (path) => {
  await p.goto(base + path)
  await p.locator('main>*').first().waitFor({ state: 'attached' })
}
const click = (text) => p.getByRole('button', { name: text, exact: true }).click()
const snap = async (name) => {
  await p.waitForTimeout(440)
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), p.viewportSize().width)
  await p.screenshot({ path: '../docs/ui/connected/' + name + '-' + p.viewportSize().width + '.png' })
}
async function signIn(create) {
  await go('/settings/account')
  if (create) await click('创建账号')
  await p.getByLabel('用户名', { exact: true }).fill(user)
  await p.getByLabel('密码', { exact: true }).fill(password)
  await click(create ? '注册并登录' : '登录')
  await p.getByText('@' + user, { exact: true }).waitFor()
  assert.equal(await p.getByText('添加本机账号').count(), 0)
}
try {
  await open(390)
  const author = await (
    await p.request.post(base + '/api/v1/auth/register', {
      data: { username: user + '_writer', password },
    })
  ).json()
  const writer = { Authorization: 'Bearer ' + author.token }
  const post = crypto.randomUUID()
  const fixture = await p.request.post(base + '/api/v1/me/posts', {
    headers: writer,
    data: {
      id: post,
      kind: '笔记',
      tags: ['摄影'],
      theme: '摄影',
      title: '清晨去湖边',
      place: 'lake',
      body: '湖面静静的',
      images: ['lake'],
    },
  })
  assert.equal(fixture.status(), 200)
  const catalog = await (await p.request.get(base + '/api/v1/places')).json()
  assert.equal(catalog.length, 53)
  assert.equal(new Set(catalog.map((p) => p.id)).size, 53)
  assert.equal(catalog.flatMap((x) => x.spots).length, 107)
  assert.equal((await p.request.get(base + '/api/v1/me')).status(), 401)
  assert.equal((await p.request.post(base + '/api/v1/auth/register', { data: {} })).status(), 400)
  await go('/discover')
  assert.equal(await p.locator('.community [role=combobox]').count(), 0)
  await snap('discover')
  await p.locator('.storyTags button').first().click()
  await p.locator('dialog[aria-label="搜索"]').waitFor()
  assert.equal(await p.locator('dialog [type=search]').inputValue(), '#日照金山')
  await snap('tag')
  await click('关闭')
  await go('/trips/yunnan')
  await click('行程菜单')
  for (const text of ['复制公开行程', '分享行程']) {
    const action = p.getByRole('button', { name: text, exact: true })
    assert.equal((await action.innerText()).trim(), '')
    assert.ok((await action.boundingBox()).width >= 44)
  }
  await snap('trip')
  await go('/settings/account')
  await snap('login')
  await signIn(true)
  const access = await p.evaluate(() => sessionStorage.getItem('Vista:access'))
  const headers = { Authorization: 'Bearer ' + access }
  assert.equal(
    (
      await p.request.post(base + '/api/v1/auth/register', { data: { username: user, password } })
    ).status(),
    409,
  )
  assert.equal(
    (
      await p.request.post(base + '/api/v1/auth/login', {
        data: { username: user, password: 'invalidPass1' },
      })
    ).status(),
    401,
  )
  assert.equal(
    (
      await p.request.put(base + '/api/v1/me/preferences', {
        headers,
        data: { interests: ['摄影'], hiddenTopics: ['摄影'] },
      })
    ).status(),
    400,
  )
  console.log('PASS catalog, icon buttons, search, registration, auth and validation')
  await go('/settings/interests')
  await click('不想看摄影')
  await p.locator('[aria-label="不想看摄影"][aria-pressed=true]').waitFor()
  await click('喜欢攻略')
  await p.locator('[aria-label="喜欢攻略"][aria-pressed=true]').waitFor()
  await snap('preferences')
  await go('/settings/profile')
  await p.getByLabel('昵称', { exact: true }).fill('望野旅人')
  await click('保存资料')
  await p.waitForURL('**/settings')
  await click('返回')
  await open(1440)
  await signIn(false)
  await go('/settings/interests')
  await p.locator('[aria-label="不想看摄影"][aria-pressed=true]').waitFor()
  await snap('preferences')
  await go('/me')
  await p.getByRole('heading', { name: '望野旅人' }).waitFor()
  await go('/discover')
  assert.equal(await p.locator('.post a[href="/notes/' + post + '"]').count(), 0)
  await click('搜索')
  await p.locator('dialog [type=search]').fill('#摄影')
  await p.locator('dialog a[href="/notes/' + post + '"]').waitFor()
  assert.equal(
    (await p.request.delete(base + '/api/v1/me/publications/' + post, { headers: writer })).status(),
    200,
  )
  await click('关闭')
  await go('/settings/account')
  await click('退出登录')
  await p.getByRole('button', { name: '登录', exact: true }).waitFor()
  await go('/trips/yunnan')
  await snap('trip')
  await go('/discover')
  assert.ok(await p.locator('.post a[href="/notes/n0"]').count())
  await snap('discover')
  assert.deepEqual(errors, [])
  console.log(
    'PASS account isolation, MySQL profile and preferences across sessions, explicit search and logout',
  )
} catch (e) {
  console.log(p.url(), errors, (await p.locator('body').innerText()).slice(0, 280))
  throw e
} finally {
  await browser.close()
}
