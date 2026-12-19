import assert from 'node:assert/strict'
import { randomUUID as id, randomBytes } from 'node:crypto'
import { choose, accept } from './controls.mjs'
import { chromium } from 'playwright-core'

const base = process.env.BASE_URL || 'http://127.0.0.1:5173'
if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) throw Error('Local test only')
const api = base + '/api/v1'
async function visitor() {
  const data = {
    username: 'visitor_' + randomBytes(4).toString('hex'),
    password: randomBytes(16).toString('hex'),
  }
  const r = await fetch(api + '/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  assert.equal(r.status, 201)
  const { token, data: me } = await r.json()
  const call = async (path, body, method = body ? 'POST' : 'GET', expected = 200) => {
    const r = await fetch(api + '/me' + path, {
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      method,
      body: JSON.stringify(body),
    })
    assert.equal(r.status, expected, method + ' ' + path + ' returned ' + r.status)
    if (r.headers.get('content-type')?.includes('json')) return r.json()
  }
  return { id: me.id, call, token, read: () => call('/workspace') }
}
const [a, b, c] = await Promise.all([visitor(), visitor(), visitor()])
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
const errors = []
const page = async (user, width) => {
  const p = await browser.newPage({ viewport: { width, height: 844 }, locale: 'zh-CN' })
  p.setDefaultTimeout(14000)
  p.on('pageerror', (err) => errors.push(err.message))
  p.on('response', (r) => {
    if (r.status() >= 400 && r.url().includes('/api/')) errors.push(r.status() + ' ' + r.url())
  })
  await p.addInitScript((token) => sessionStorage.setItem('Vista:access', token), user.token)
  return p
}
const click = (p, name) =>
  p
    .getByRole('button', { name, exact: typeof name === 'string' })
    .first()
    .click()
const go = async (p, path) => {
  await p.goto(base + path)
  await p.locator('main>*').first().waitFor({ state: 'attached' })
}
const snap = async (p, name) => {
  await p.waitForTimeout(400)
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), p.viewportSize().width)
  await p.screenshot({ path: '../docs/ui/connected/' + name + '-' + p.viewportSize().width + '.png' })
}
let postId, obs, p, sharedId
try {
  p = await page(a, 390)
  await go(p, '/trips')
  await click(p, '新建行程')
  const dateKey = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10)
  await click(p, dateKey)
  await click(p, new Date(Date.parse(dateKey) + 86400000).toISOString().slice(0, 10))
  await p.locator('dialog details summary').click()
  await p.getByLabel('行程名称').fill('沿湖慢行')
  await click(p, '开始规划')
  await p.waitForURL('**/trips/*')
  const trip = (await a.read()).trips[0]
  assert.equal(trip.name, '沿湖慢行')
  await click(p, '行程菜单')
  await click(p, /记一笔/)
  await p.getByLabel('手帐正文').fill('只留给自己的日落')
  await p.getByLabel('选择照片').setInputFiles('public/p/lake.webp')
  await p.getByLabel('图注', { exact: true }).waitFor()
  await p.getByText('私密草稿已同步').waitFor()
  await click(p, '关闭手帐编辑器')
  await p.reload()
  await click(p, '行程菜单')
  await click(p, /记一笔/)
  assert.equal(await p.getByLabel('手帐正文').inputValue(), '只留给自己的日落')
  await click(p, '保存到手帐')
  await p.waitForURL('**/journals/**')
  await p.reload()
  await p.getByText('只留给自己的日落', { exact: true }).first().waitFor()
  await snap(p, 'private-journal')
  const doc = (await a.call('/documents')).journal
  const entry = doc.data.entries[0]
  const image = entry.blocks.find((x) => x.kind === 'photo').src
  const photo = '/media/' + image.split(':').at(-1)
  await b.call(photo, undefined, 'GET', 404)
  await a.call(photo)
  assert.equal((await b.call('/documents')).journal, undefined)
  await b.call('/documents/journal?revision=0', doc.data, 'PUT', 403)
  await a.call('/documents/journal?revision=0', doc.data, 'PUT', 409)
  assert.deepEqual(doc.data.drafts, {})
  assert.equal(entry.tripId, trip.id)
  const deleted = await a.call(
    '/documents/journal?revision=' + doc.revision,
    { ...doc.data, entries: [], trash: entry },
    'PUT',
  )
  assert.ok(deleted.data.trashUntil > Date.now())
  await a.call('/documents/journal?revision=' + deleted.revision, doc.data, 'PUT')
  console.log(
    'PASS Chrome trip creation, journal draft resume, save, restore, private photo, version checks',
  )
  await click(p, '分享手帐')
  await p.locator('.pickPart').filter({ hasText: '照片' }).first().click()
  await click(p, /下一步 · 已选/)
  await p.getByLabel('分享标题').fill('湖面的一缕光')
  await click(p, '公开地点')
  await p.locator('dialog [aria-label="选择雾岚湖"]').click()
  await click(p, '预览分享')
  await click(p, '发布手帐')
  await accept(p)
  await p.waitForURL('**/notes/*')
  sharedId = new URL(p.url()).pathname.split('/').at(-1)
  const published = (await b.read()).posts.find((x) => x.id === sharedId)
  assert.doesNotMatch(JSON.stringify(published), /private:|只留给自己|tripId/)
  const publicImage = '/media/' + published.images[0].split(':')[1]
  await b.call(publicImage)
  await a.call('/publications/' + sharedId, undefined, 'DELETE')
  sharedId = undefined
  await b.call(publicImage, undefined, 'GET', 404)
  await a.call(photo)
  console.log('PASS explicit journal excerpt, independent public image and withdrawal')
  await go(p, '/discover')
  await click(p, '发布')
  await click(p, '写笔记')
  await p.getByLabel('标题', { exact: true }).fill('等雾散的早晨')
  await p.locator('dialog textarea').first().fill('沿着北岸一直走，水面有一层薄雾。')
  await p.locator('dialog input[type=file]').first().setInputFiles('public/p/lake.webp')
  await p.getByLabel('移除图片').first().waitFor()
  await click(p, '发布笔记')
  await p.waitForURL('**/notes/*')
  postId = new URL(p.url()).pathname.split('/').at(-1)
  const q = await page(b, 1440)
  await go(q, '/notes/' + postId)
  await q.locator('h1').first().waitFor()
  await click(q, '收藏')
  await q.getByRole('button', { name: '已收藏' }).first().waitFor()
  await click(q, /点赞/)
  await q.getByRole('button', { name: '点赞 1' }).waitFor()
  await click(q, '关注')
  await q.getByRole('button', { name: '已关注' }).waitFor()
  await q.getByLabel('写下评论').fill('北岸好美')
  await q.getByLabel('写下评论').press('Enter')
  await q.getByText('北岸好美', { exact: true }).waitFor()
  await snap(q, 'community-live')
  const own = (await a.read()).posts.find((x) => x.id === postId)
  assert.equal(own.comments[0].user, b.id)
  assert.equal(own.likes, 1)
  await a.call('/posts/' + postId + '/comments', { id: id(), reply: b.id, text: '谢谢' })
  await c.call('/publications/' + postId, undefined, 'DELETE', 403)
  await b.call('/media/' + own.images[0].split(':')[1])
  await a.call('/posts', { ...own, id: id(), images: [image] }, 'POST', 400)
  console.log(
    'PASS Chrome photo publish, read, like, favorite, follow, comment, reply, owner-only withdrawal',
  )
  obs = id()
  const moment = {
    id: obs,
    proof: (
      await a.call('/vicinity', {
        place: 'hz-bridge',
        spot: 'hz-bridge-inside',
        lat: 30.2604,
        lng: 120.1425,
        accuracy: 8,
        taken: Date.now(),
      })
    ).proof,
    place: 'hz-bridge',
    spot: 'hz-bridge-inside',
    text: '近岸有雾',
    fields: { 能见度: '一般' },
    observedAt: Date.now(),
    images: [],
  }
  await a.call('/observations', { ...moment, spot: 'sea0' }, 'POST', 400)
  await a.call('/observations', { ...moment, observedAt: Date.now() + 60000 }, 'POST', 400)
  await a.call('/observations', moment)
  for (const kind of ['helpful', 'helpful', 'reports'])
    await b.call('/publications/' + obs + '/' + kind + '?active=true', undefined, 'PUT')
  const o = (await c.read()).observations.find((x) => x.id === obs)
  assert.deepEqual(o.helpful, [b.id])
  assert.deepEqual(o.reports, [])
  console.log('PASS scene validation, deduplication, private reports')
  await browser.close()
  await testTrip(trip)
  assert.deepEqual(errors, [])
} catch (e) {
  console.log(
    errors,
    p?.url(),
    await p
      ?.locator('body')
      .innerText({ timeout: 1000 })
      .then((s) => s.slice(-420))
      .catch(() => ''),
  )
  throw e
} finally {
  await browser.close()
  if (sharedId) await a.call('/publications/' + sharedId, undefined, 'DELETE')
  if (postId) await a.call('/publications/' + postId, undefined, 'DELETE')
  if (obs) await a.call('/publications/' + obs, undefined, 'DELETE').catch(() => {})
}

async function testTrip(trip) {
  const team = id(),
    day = trip.days[0].date
  const path = '/teams/' + team + '/'
  const req = {
    id: team,
    trip: trip.id,
    name: '湖边摄影 · 联调测试',
    place: 'lake',
    start: day,
    end: day,
    from: '深圳',
    interest: '摄影',
    pace: '慢慢走',
    body: '本地自动验收',
    budget: 0,
    limit: 2,
  }
  const version = '/trips/' + trip.id + '?version='
  const start = Date.now() + 7200000
  const date = new Date(start + 8 * 3600000).toISOString().slice(0, 10)
  const ride = {
    id: id(),
    date,
    zone: 'Asia/Shanghai',
    toZone: 'Asia/Shanghai',
    name: '私人车次',
    kind: '火车',
    from: '南站',
    to: '北站',
    seat: '私密座位',
    note: '私人备注',
    price: 28000,
    currency: 'CNY',
    costType: '实际',
    status: '已订',
    start,
    end: start + 3600000,
    locked: true,
    shareTime: true,
    sharePlace: false,
    reminders: [],
  }
  trip.items = [ride]
  await a.call(version + 1, trip, 'PUT')
  await a.call(version + 1, trip, 'PUT', 409)
  await b.call(version + 2, trip, 'PUT', 403)
  await a.call('/teams', req)
  await a.call(path + 'pause', {})
  await b.call(path + 'apply', {}, 'POST', 409)
  await a.call(path + 'resume', {})
  await b.call(path + 'apply', {})
  await b.call(path + 'apply', {}, 'POST', 409)
  await c.call(path + 'apply', {})
  const teamOf = async (user) => (await user.read()).mates.find((x) => x.id === team)
  const apps = (await teamOf(a)).apps
  await c.call(path + 'approve', { application: apps[0].id }, 'POST', 403)
  const attempts = await Promise.allSettled(
    apps.map((app) => a.call(path + 'approve', { application: app.id })),
  )
  assert.equal(attempts.filter((x) => x.status === 'fulfilled').length, 1)
  assert.ok(attempts.find((x) => x.status === 'rejected').reason.message.includes('409'))
  const accepted = (await teamOf(a)).apps.find((x) => x.state === '已通过')
  const [member, out] = accepted.user === b.id ? [b, c] : [c, b]
  await member.call(path + 'chat', { text: '只在小组里说' })
  await member.call(path + 'option', { place: 'lake' })
  await member.call(path + 'vote', { place: 'lake' })
  await out.call(path + 'chat', { text: '无权限' }, 'POST', 403)
  assert.equal((await teamOf(a)).group.votes[member.id], 'lake')
  assert.equal((await teamOf(out)).group.chat.length, 0)
  assert.equal((await out.read()).trips.length, 0)
  const shared = (await member.read()).trips[0]
  assert.ok(!/私密座位|私人备注|南站|私人车次/.test(JSON.stringify(shared)))
  await member.call(
    '/trips/' + trip.id + '/reminders/' + ride.id + '?version=2',
    { reminders: [{ event: '出发', user: member.id, minutes: 30, version: 1, since: Date.now() }] },
    'PUT',
  )
  assert.deepEqual((await a.read()).trips[0].items[0].reminders, [])
  const draft = {
    ownerId: member.id,
    id: id(),
    tripId: trip.id,
    tripItemId: ride.id,
    day,
    time: '13:10',
    zone: 'Asia/Shanghai',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    stamp: true,
    place: '窗边',
    blocks: [{ id: id(), kind: 'body', text: '路上看到一片海' }],
  }
  await member.call(
    '/documents/journal?revision=0',
    { version: 1, entries: [draft], drafts: {}, covers: {} },
    'PUT',
  )
  await member.call(path + 'leave', {})
  const memory = (await member.call('/documents')).journal.data.entries[0]
  assert.equal(memory.tripId, null)
  assert.equal(memory.tripItemId, null)
  assert.equal(memory.place, '窗边')
  await a.call(path + 'close', {})
  await c.call(path + 'apply', {}, 'POST', 409)
  assert.equal((await member.read()).trips.length, 0)
  console.log('PASS concurrent approval, membership, chat, vote, restricted trip, personal rules, exit')
  const due = Date.now() + 4500
  ride.reminders = [
    {
      event: '出门',
      user: a.id,
      road: 45,
      buffer: 30,
      minutes: 15,
      custom: due,
      version: 1,
      since: Date.now(),
    },
  ]
  const cancelled = structuredClone(ride)
  cancelled.id = id()
  trip.items.push(cancelled)
  await a.call(version + 2, trip, 'PUT')
  cancelled.status = '已取消'
  ride.reminders[0].version++
  ride.reminders[0].custom += 500
  await a.call(version + 3, trip, 'PUT')
  await new Promise((r) => setTimeout(r, 9800))
  const alerts = (await a.read()).messages.filter((m) => m.url.startsWith('/trips/'))
  assert.equal(alerts.length, 1)
  assert.equal(alerts[0].at, due + 500)
  assert.ok(alerts[0].text.includes('该出门了'))
  await a.call('/read', { ids: [alerts[0].id] }, 'PUT')
  assert.equal((await a.read()).messages.find((m) => m.id === alerts[0].id).read, true)
  console.log('PASS server dispatch without browser, rescheduling, idempotent inbox and read state')
}
