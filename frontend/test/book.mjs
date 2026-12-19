import { chromium } from 'playwright-core'
import { randomBytes, randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { accept } from './controls.mjs'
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

let p
try {
  p = await page(a, 390)
  await go(p, '/journals/loose')
  await button(p, '记下第一笔').first().click()
  await p.getByLabel('手帐正文').fill('海岸边的风把旅行日历翻到了下一页。')
  await button(p, '手绘贴纸').click()
  const cv = p.getByLabel('手绘画纸')
  await cv.waitFor()
  const bnd = await cv.boundingBox()
  await p.mouse.move(bnd.x + 44, bnd.y + 68)
  await p.mouse.down()
  for (let x = 0; x < 200; x += 2) await p.mouse.move(bnd.x + 44 + x, bnd.y + 54 + 15 * Math.sin(x / 16))
  await p.mouse.up()
  await p.getByLabel('贴纸文字').fill('大鹏 · 晴')
  await button(p, '盖章').click()
  await snap(p, 'stamp')
  await button(p, '插入手帐').click()
  await p.getByText('私密草稿已同步').waitFor()
  await button(p, '保存到手帐').click()
  await button(p, '导出手帐').waitFor()
  await p.reload()
  await button(p, '导出手帐').click()
  await button(p, '预览长图 · 1 笔').click()
  await p.locator('.bookPreview').waitFor()
  await snap(p, 'long')
  const saved = p.waitForEvent('download')
  await button(p, '保存长图 1 / 1').click()
  assert.match((await saved).suggestedFilename(), /\.png$/)
  await button(p, '重新选择').click()
  await button(p, '打印预览').click()
  await p.locator('.vistaPrint img').waitFor({ state: 'attached' })
  await p.emulateMedia({ media: 'print' })
  assert.ok(await p.locator('.vistaPrint img').isVisible())
  assert.ok(!(await p.locator('main').isVisible()))
  const pdf = await p.pdf({ format: 'A4', printBackground: true })
  assert.ok(pdf.byteLength > 5000)
  const entry = (await a.call('/documents')).journal.data.entries[0]
  assert.equal((await a.call('/media/unused')).total, 0)
  assert.equal((await a.call('/media/unused', 'DELETE')).removed, 0)
  await b.call(
    '/media/' +
      entry.blocks
        .find((x) => x.kind === 'photo')
        .src.split(':')
        .at(-1),
    'GET',
    undefined,
    404,
  )
  await p.emulateMedia({ media: 'screen' })
  const local = {
    ...entry,
    id: randomUUID(),
    blocks: [{ id: randomUUID(), kind: 'body', text: '来自旧手帐' }],
  }
  await p.evaluate(
    (entry) =>
      localStorage.setItem(
        'Vista:journal:v1:' + entry.ownerId,
        JSON.stringify({
          version: 1,
          entries: [entry, { ...entry, id: crypto.randomUUID(), ownerId: 'demo' }],
        }),
      ),
    local,
  )
  await go(p, '/journals')
  await button(p, '导入本账号的旧手帐 · 1 笔').click()
  await p.locator('dialog label').filter({ hasText: '来自旧手帐' }).click()
  await button(p, '导入选中记录').click()
  await accept(p)
  await p.locator('dialog').waitFor({ state: 'hidden' })
  const merged = (await a.call('/documents')).journal.data.entries
  assert.equal(merged.length, 2)
  assert.ok(merged.some((x) => x.id === local.id))
  console.log('PASS optional import, no overwrite and demo account exclusion')
  assert.deepEqual(errors, [])
  console.log(
    'PASS private handwriting, stamp, reload, PNG, isolated A4 print PDF and cross-account denial',
  )
} catch (e) {
  console.log(
    errors,
    await p
      ?.locator('body')
      .innerText()
      .then((s) => s.slice(-480)),
  )
  throw e
} finally {
  await browser.close()
}
