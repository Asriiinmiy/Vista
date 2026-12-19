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

const c = await member()
const posts = []
let p
try {
  for (const [u, theme, place, title] of [
    [a, '摄影', 'hz-bridge', '断桥的冬日清晨'],
    [a, '摄影', 'hz-moon', '白堤日落拍摄机位'],
    [c, '徒步', 'hill', '走过层层稻田'],
    [c, '人文', 'town', '木窗里的小镇'],
  ]) {
    const post = randomUUID()
    await u.call('/posts', 'POST', {
      id: post,
      theme,
      kind: '笔记',
      place,
      images: [theme === '摄影' ? 'lake' : 'hill'],
      title,
      tags: [theme],
      body: '走走停停',
    })
    posts.push({ post, u })
  }
  const feed = async () =>
    (await b.call('/workspace')).posts
      .filter((p) => posts.some((x) => x.post === p.id))
      .sort((x, y) => (x.position ?? Infinity) - (y.position ?? Infinity))
  const pref = async (interests, hiddenTopics = []) =>
    b.call('/preferences', 'PUT', { interests, hiddenTopics })
  assert.equal((await feed()).length, 4)
  await pref(['摄影'])
  let rows = await feed()
  assert.equal(rows[0].theme, '摄影')
  assert.equal(rows[0].reason, '偏好 · 摄影')
  await b.call('/history', 'POST', { kind: 'post', term: rows[0].id })
  assert.notEqual((await feed())[0].id, rows[0].id)
  await pref([], ['摄影'])
  assert.ok((await feed()).filter((p) => p.theme === '摄影').every((p) => !p.position))
  await pref([])
  await b.call('/publications/' + posts[0].post + '/favorites?active=true', 'PUT')
  assert.equal((await feed())[0].theme, '摄影')
  await a.call('/posts/' + posts[0].post + '/visibility', 'PUT', { audience: 'personal' })
  assert.equal((await feed()).length, 3)
  p = await page(b, 390)
  await go(p, '/discover')
  const target = posts[1].post
  await button(
    p.locator('article.post').filter({ has: p.locator('a[href="/notes/' + target + '"]') }),
    '推荐选项',
  ).click()
  await button(p, '少看类似内容').click()
  await p.waitForFunction(() => !document.querySelector('dialog'))
  await p.waitForTimeout(700)
  assert.ok(!(await feed()).find((n) => n.id === target).position)
  await go(p, '/settings/interests')
  await button(p, '恢复减少推荐的 1 篇作品').click()
  await p.getByLabel('个性化推荐').click()
  await p.waitForTimeout(750)
  assert.equal((await b.call('/documents')).settings.data.noPersonal, true)
  assert.ok((await feed()).every((n) => n.position && ['近期分享', '近期讨论较多'].includes(n.reason)))
  await snap(p, 'recommend')
  assert.deepEqual(errors, [])
  console.log(
    'PASS server ranking, interests, seen demotion, saved affinity, hard filters, personal visibility, feedback, undo, opt-out',
  )
  await go(p, '/places')
  await p.getByLabel('搜索地点', { exact: true }).fill('Hangzhou 湖泊')
  await p.locator('.locations a').first().waitFor()
  assert.equal(await p.locator('.locations a').count(), 3)
  await p.locator('.locations a').first().click()
  await p.waitForURL('**/places/hz-bridge')
  await p.goBack()
  await p.waitForURL(/places\?/)
  assert.equal(await p.locator('.locations a').count(), 3)
  if (!(await button(p, '重置筛选').isVisible())) await button(p, '筛选').click()
  await button(p, '重置筛选').click()
  await choose(p, '城市', '杭州')
  await choose(p, '现场与资料', '可定位')
  assert.equal(await p.locator('.locations a').count(), 4)
  await snap(p, 'catalog')
  await button(p, '搜索').click()
  await p.locator('dialog [type=search]').fill('杭州 #摄影')
  await p.locator('dialog a[href="/notes/' + target + '"]').waitFor()
  assert.equal(await p.locator('dialog a[href="/notes/' + posts[0].post + '"]').count(), 0)
  await snap(p, 'multisearch')
  console.log(
    'PASS pinyin, multi-keyword topics, URL state, city, coordinates, explicit search visibility',
  )
} catch (e) {
  console.error(
    errors,
    await p
      ?.locator('body')
      .innerText()
      .then((t) => t.slice(-430)),
  )
  throw e
} finally {
  for (const { u, post } of posts) await u.call('/publications/' + post, 'DELETE')
  await browser.close()
}
