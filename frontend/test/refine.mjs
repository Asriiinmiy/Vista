import { choose, accept } from './controls.mjs'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const b = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
const p = await b.newPage({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  locale: 'zh-CN',
})
const errors = []
p.on('dialog', (d) => d.accept())
p.on('pageerror', (e) => errors.push(e.message))
p.on('console', (m) => {
  if (['warning', 'error'].includes(m.type())) errors.push(m.text())
})
p.setDefaultTimeout(8000)
await p.clock.setFixedTime(new Date('2026-12-13T09:40:00+08:00'))
const go = async (path) => {
  await p.goto((process.env.BASE_URL || 'http://127.0.0.1:5173') + path)
  await p.locator('main>*').first().waitFor({ state: 'attached' })
}
const snap = async (name) => {
  await p.waitForTimeout(320)
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await p.screenshot({ path: '../docs/ui/refine/' + name + '.png' })
}
const button = (name) => p.getByRole('button', { name, exact: true }).first()
const field = (name) => p.getByLabel(name, { exact: true }).first()
const close = async () => {
  await p.keyboard.press('Escape')
  await p.locator('dialog').waitFor({ state: 'detached' })
}
const write = async () => {
  await button('发布').click()
  await button('写笔记').click()
  await p.locator('dialog textarea').waitFor()
}
try {
  await go('/discover')
  await p.locator('.record').click()
  await choose(p, '点位', '南入口')
  await p.goBack()
  await p.locator('.record').click()
  await p.locator('.highlight').waitFor()
  assert.match(await p.locator('.highlight').innerText(), /北岸观景台/)
  await choose(p, '点位', '南入口')
  await button('1 小时').click()
  await p.goBack()
  await p.locator('.more').click()
  assert.equal(await field('点位').innerText(), '全部点位')
  assert.equal(await button('3 小时').getAttribute('aria-pressed'), 'true')
  await p.getByRole('button', { name: /记一笔/ }).click()
  await field('手帐正文').fill('北岸随记')
  await close()
  await go('/journals/baisha')
  await button('记一笔').click()
  assert.equal(await field('归入手帐').innerText(), '白沙 · 大风的一天')
  assert.equal(await field('手帐正文').inputValue(), '')
  await field('手帐正文').fill('白沙随记')
  await button('保存到手帐').click()
  await p.locator('.located').waitFor()
  assert.ok(p.url().includes('/journals/baisha'))
  await go('/journals')
  await p.locator('.draftList summary').click()
  await p.locator('.draftList button').click()
  assert.equal(await field('手帐正文').inputValue(), '北岸随记')
  await close()
  await go('/discover')
  await write()
  await p.locator('dialog textarea').fill('公开笔记正文')
  await field('标题').fill('今天在北岸')
  await p.locator('dialog input[type=file]').setInputFiles('public/p/blue.webp')
  await p.locator('dialog .thumb').waitFor()
  await close()
  await p.reload()
  await write()
  assert.equal(await p.locator('dialog textarea').inputValue(), '公开笔记正文')
  assert.equal(await field('标题').inputValue(), '今天在北岸')
  await p.locator('dialog .thumb').waitFor()
  await button('发布笔记').click()
  await p.locator('.storyBody').waitFor()
  await write()
  assert.equal(await p.locator('dialog textarea').inputValue(), '')
  await close()
  console.log(
    'PASS explicit observation, all filters, contextual draft recovery, public draft lifecycle',
  )
  await go('/discover')
  assert.equal(await p.locator('.community [role=combobox]').count(), 0)
  await button('搜索').click()
  await p.locator('dialog [type=search]').fill('#攻略')
  await p.locator('dialog a[href^="/notes/"]').first().waitFor()
  await snap('topics-390')
  await close()
  await p.evaluate(() => scrollTo(0, 0))
  const cdp = await p.context().newCDPSession(p)
  const touch = (type, x) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x ? [{ x, y: 160 }] : [] })
  await touch('touchStart', 300)
  for (let x = 280; x >= 100; x -= 20) {
    await p.waitForTimeout(35)
    await touch('touchMove', x)
  }
  await touch('touchEnd')
  await p.locator('.snow').waitFor()
  await p.waitForTimeout(500)
  await p.locator('.hero a').tap()
  await p.waitForURL('**/places/snow')
  console.log('PASS topic search, hero swipe and tap')
  await go('/notes/n4')
  await p.locator('section .counter.counting').waitFor()
  await p.waitForFunction(
    () => getComputedStyle(document.querySelector('section .counter')).opacity === '1',
  )
  await snap('note-390')
  await p.locator('section .canvas').tap()
  await p.locator('dialog.zoomView').waitFor()
  await p.keyboard.press('ArrowRight')
  await p.locator('dialog .counter', { hasText: '2 / 2' }).waitFor()
  await p.goBack()
  await p.locator('dialog').waitFor({ state: 'detached' })
  assert.match(await p.locator('.current img').getAttribute('alt'), /第 2 张/)
  assert.equal(await button('评论，1 条').count(), 1)
  await p.locator('.storyBody h2').waitFor()
  await p.reload()
  await p.locator('section .current img').waitFor()
  await p.waitForTimeout(300)
  assert.equal(await p.locator('.counting').count(), 0)
  await p.locator('.excerpt').evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await snap('summary-390')
  await go('/me')
  await snap('profile-390')
  await button('我的行程').click()
  await p.locator('a.line[href="/trips/yunnan"]').click()
  await p.locator('.tripHeading').waitFor()
  await p.goBack()
  await p.locator('.libraryTabs .active').filter({ hasText: '行程' }).waitFor()
  console.log('PASS photo hint, back, photo description, comments, profile tab')
  await p.setViewportSize({ width: 1440, height: 900 })
  await go('/notes/n4')
  await p.locator('.storyBody').waitFor()
  await snap('note-1440')
  await p.evaluate(() => {
    const data = JSON.parse(localStorage.getItem('Vista:v1'))
    data.observations = []
    localStorage.setItem('Vista:v1', JSON.stringify(data))
  })
  await p.reload()
  await p.locator('.storyBody .line', { hasText: '近 3 小时还没有新的现场分享' }).waitFor()
  assert.deepEqual(errors, [])
  console.log('PASS summary empty state and console')
} catch (e) {
  console.log(p.url(), errors, (await p.locator('body').innerText()).slice(-360))
  throw e
} finally {
  await b.close()
}
