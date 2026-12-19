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
  await p.screenshot({
    path: '../docs/ui/review3-check/' + name + '-' + p.viewportSize().width + '.png',
  })
}

try {
  const d = '2027-08-18',
    baseTrip = '/trips/' + id
  const time = (h) => Date.parse(d + 'T' + h + ':00+08:00')
  const station = (name, h, place, kind = '景点') => ({
    id: randomUUID(),
    name,
    kind,
    place,
    date: d,
    zone: 'Asia/Shanghai',
    toZone: 'Asia/Shanghai',
    currency: 'CNY',
    price: 500,
    costType: '预计',
    locked: kind !== '景点',
    status: '计划中',
    shareTime: true,
    sharePlace: true,
    note: 'private comment',
    start: time(h),
    end: time(kind === '景点' ? '15:00' : '18:30'),
    reminders: [],
  })
  const t = {
    id,
    name: '深圳一日',
    photo: 'sea',
    days: [{ id: randomUUID(), date: d }],
    items: [
      station('大鹏半岛', '13:00', 'sea'),
      {
        ...station('深圳北至广州南', '17:30', undefined, '火车'),
        code: 'G108',
        from: '深圳北',
        to: '广州南',
      },
    ],
  }
  await a.call(baseTrip + '?version=0', 'PUT', t)
  const read = async () => (await a.call('/workspace')).trips.find((t) => t.id === id)
  const prompt = '下午下雨，换个室内地点，保留 17:30 的火车'
  const p = await page(a, 390)
  await go(p, baseTrip)
  await p.getByText('问 AI', { exact: true }).click()
  await button(p, prompt).click()
  await p.locator('.change').waitFor()
  await snap(p, 'proposal')
  await button(p, '取消').click()
  assert.equal((await read()).version, 1)
  await button(p, prompt).click()
  await button(p, '应用这次调整').click()
  await button(p, '撤销这次调整').waitFor()
  const result = await read()
  assert.equal(result.items[0].place, 'art')
  assert.equal(result.items[0].note, 'private comment')
  assert.equal(result.items[1].start, time('17:30'))
  await button(p, '撤销这次调整').click()
  await button(p, '撤销这次调整').waitFor({ state: 'hidden' })
  assert.equal((await read()).items[0].place, 'sea')
  await go(p, baseTrip)
  await p.locator('.period').click()
  await button(p, '2027-08-19').click()
  await p.getByText(/移到待计划/).waitFor()
  await snap(p, 'shrink')
  await button(p, '移至待计划并保存').click()
  await p.locator('.period').filter({ hasText: '08.19' }).waitFor()
  assert.equal((await read()).backlog.length, 2)
  await button(p, '撤销').click()
  await p.locator('.period').filter({ hasText: '08.18' }).waitFor()
  assert.equal((await read()).items.length, 2)
  await go(p, '/places/hz-westlake')
  const href = () => p.getByRole('link', { name: '导航', exact: true }).getAttribute('href')
  const original = await href()
  await button(p, '断桥残雪').first().click()
  assert.notEqual(original, await href())
  assert.match(await href(), /120.1425/)
  await button(p, '我在现场').click()
  await p.context().grantPermissions(['geolocation'])
  await p.context().setGeolocation({ latitude: 31, longitude: 121, accuracy: 9 })
  await p.locator('dialog textarea').fill('合成的现场草稿')
  await button(p, '核验本次位置').click()
  await p.getByText(/当前位置在范围外/).waitFor()
  await p.keyboard.press('Escape')
  await button(p, '我在现场').click()
  assert.equal(await p.locator('dialog textarea').inputValue(), '合成的现场草稿')
  await p.keyboard.press('Escape')
  await button(p, '我在现场').click()
  for (const [code, label] of [
    [1, '未授权'],
    [2, '暂时无法获取位置'],
    [3, '定位超时'],
    [0, '当前环境不支持定位'],
  ]) {
    await p.evaluate(
      (code) =>
        Object.defineProperty(navigator, 'geolocation', {
          configurable: true,
          value: code
            ? {
                getCurrentPosition(_, reject) {
                  reject({ code })
                },
              }
            : undefined,
        }),
      code,
    )
    await p.getByRole('button', { name: /核验本次位置|重新核验/ }).click()
    await p.locator('dialog').getByText(new RegExp(label)).first().waitFor()
    assert.equal(await p.locator('dialog textarea').inputValue(), '合成的现场草稿')
  }
  await snap(p, 'geo-failure')
  await p.keyboard.press('Escape')
  console.log('PASS simulated denied, unavailable, timeout, unsupported and preserved text')
  await p.setViewportSize({ width: 1440, height: 900 })
  await go(p, '/assistant?trip=' + id + '&day=' + d)
  await button(p, prompt).click()
  await p.locator('.change').waitFor()
  await snap(p, 'proposal')
  console.log(
    'PASS proposal cancel apply preserve undo, ticket displacement and undo, POI switch, distant draft',
    errors,
  )
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
