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

import { createServer } from 'node:http'
const seen = []
const fixture = createServer(async (req, res) => {
  let raw = ''
  for await (const chunk of req) raw += chunk
  const data = JSON.parse(raw)
  if (data.model !== 'vista-local-test') {
    res.writeHead(400)
    return res.end()
  }
  seen.push(data)
  if (seen.length === 3) {
    res.writeHead(503)
    return res.end()
  }
  res.writeHead(200, { 'Content-Type': 'text/event-stream' })
  const words =
    seen.length < 4
      ? ['测试回答', '第二段']
      : [
          JSON.stringify({
            stops: [
              {
                date: '2027-05-01',
                place: seen.length === 4 ? 'not-real' : 'sea',
                time: '11:00',
                currency: 'CNY',
                price: 0,
                extra: 'discard this',
              },
            ],
          }),
        ]
  for (const word of words)
    res.write('data: ' + JSON.stringify({ choices: [{ delta: { content: word } }] }) + '\n\n')
  res.end('data: [DONE]\n\n')
})
let p
const thread = '/assistant/' + id
const call = async (user, args, status = 200) => {
  const r = await fetch(api + '/me' + thread, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + user.token,
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify({ place: 'sea', mode: '攻略总结', question: '去海边', version: 0, ...args }),
  })
  assert.equal(r.status, status)
  return r.text()
}
try {
  const info = await a.call('/assistant')
  await call(a, { mode: '预算分析', trip: randomUUID() }, 403)
  await call(a, { mode: '群聊摘要', team: randomUUID() }, 403)
  await call(a, { model: true, consent: false }, 403)
  assert.match(await call(a, { question: '只在站内的问题' }), /大鹏半岛/)
  await call(a, {}, 409)
  assert.deepEqual(await b.call(thread), [])
  await b.call(thread, 'DELETE')
  assert.equal((await a.call(thread)).length, 1)
  if (process.env.VISTA_FIXTURE === '1') {
    assert.equal(info.configured, true)
    await new Promise((resolve) => fixture.listen(18892, '127.0.0.1', resolve))
    for (const version of [1, 2, 3]) {
      const output = await call(a, {
        model: true,
        consent: true,
        version,
        question: '模型测试' + version,
      })
      if (version === 3) assert.match(output, /error/)
      else assert.match(output, /第二段/)
    }
    assert.equal(seen[1].messages[1].content, '模型测试1')
    assert.ok(!JSON.stringify(seen).includes('只在站内的问题'))
    assert.equal((await a.call('/assistant')).used, 2)
    assert.equal((await a.call(thread)).length, 3)
    const plan = {
      text: '海边散步',
      days: 1,
      people: 1,
      must: 'sea',
      budget: 500,
      unit: '总计',
      preference: '徒步',
      start: '2027-05-01',
      consent: true,
    }
    await a.call('/assistant/plan', 'POST', plan, 422)
    const ok = await a.call('/assistant/plan', 'POST', plan)
    assert.equal(ok.stops[0].place, 'sea')
    assert.equal(ok.stops[0].extra, undefined)
    assert.equal((await a.call('/assistant')).used, 3)
    assert.equal((await a.call('/workspace')).trips.length, 0)
    console.log('PASS invalid model plan rejected, valid plan sanitized, zero automatic writes')
    console.log(
      'PASS fixture SSE, multi-turn memory, external isolation, provider failure and quota refund',
    )
  } else if (!info.configured) await call(a, { model: true, consent: true, version: 1 }, 403)
  await a.call(thread, 'DELETE')
  p = await page(a, 390)
  await go(p, '/assistant/chat')
  await button(p, '开始整理').click()
  await p
    .getByText(/以上摘录来自|还没有公开攻略/)
    .first()
    .waitFor()
  await button(p, '开始整理').waitFor()
  await snap(p, 'dialogue')
  await p.getByLabel('旅行问题').fill('丽江古城')
  await button(p, '开始整理').click()
  await p.locator('.talk').nth(1).getByText(/北门/).waitFor()
  await button(p, '新对话').click()
  await button(p, '历史对话').click()
  await p.locator('dialog .grow').first().click()
  await p.locator('.talk').nth(1).waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'PASS local retrieval, source links, private history, topic change and conversation reload',
  )
} catch (e) {
  console.log(
    errors,
    await p
      ?.locator('body')
      .innerText()
      .then((s) => s.slice(0, 400)),
  )
  throw e
} finally {
  fixture.close()
  await browser.close()
}
