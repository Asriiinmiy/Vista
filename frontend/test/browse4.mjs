import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
const dir = '../docs/ui/review4-check'
mkdirSync(dir, { recursive: true })
const b = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
const errors = []
try {
  for (const width of [390, 1440]) {
    const p = await b.newPage({
      viewport: { width, height: width === 390 ? 844 : 900 },
      locale: 'zh-CN',
      hasTouch: width < 800,
      reducedMotion: 'reduce',
    })
    p.on('pageerror', (e) => errors.push(e.message))
    p.setDefaultTimeout(6800)
    const go = async (path) => {
      await p.goto('http://127.0.0.1:5173' + path)
      await p.locator('main>*').first().waitFor({ state: 'attached' })
    }
    const shot = async (name) => p.screenshot({ path: dir + '/' + name + '-' + width + '.png' })
    const ids = () =>
      p.locator('.community [data-post-id]').evaluateAll((els) => els.map((e) => e.dataset.postId))
    const again = async () => {
      await (
        width < 800
          ? p.getByRole('button', { name: '发现', exact: true })
          : p.getByRole('link', { name: '发现', exact: true })
      ).click()
      await p.waitForTimeout(280)
    }
    await go('/discover')
    const original = await ids()
    assert.equal(original.length, 16)
    const first = p.locator('.community .post').first()
    await first.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await p.waitForTimeout(1080)
    const before = await p.evaluate(() => scrollY)
    await first.locator('a').first().click()
    await p.waitForURL('**/notes/*')
    await p.goBack()
    await first.waitFor()
    await p.waitForTimeout(300)
    assert.deepEqual(await ids(), original)
    assert(Math.abs((await p.evaluate(() => scrollY)) - before) < 10)
    await again()
    const next = await ids()
    assert(!next.includes(original[0]))
    assert(next.includes(original.at(-1)))
    const second = next[0]
    await first.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await p.waitForTimeout(1080)
    await p.reload()
    await p.locator('main>*').first().waitFor()
    assert(!(await ids()).some((id) => id === original[0] || id === second))
    console.log(
      'PASS',
      width,
      'history restoration, reselect refresh, reload; count',
      (await ids()).length,
    )
    for (let i = 0; i < 16 && (await ids()).length; i++) {
      await first.evaluate((e) => e.scrollIntoView({ block: 'center' }))
      await p.waitForTimeout(1000)
      await again()
    }
    assert.equal((await ids()).length, 0)
    await p.getByText('你已经看完了这批推荐').waitFor()
    await p.getByText('你已经看完了这批推荐').scrollIntoViewIfNeeded()
    await shot('caught-up')
    await p.getByRole('button', { name: '浏览全部热门' }).click()
    await first.waitFor()
    assert.equal((await ids()).length, 16)
    await again()
    assert.equal((await ids()).length, 0)
    console.log('PASS', width, 'no recycling after exhaustion, explicit browsing')
    await go('/trips')
    for (let i = 0; i < (width > 800 ? 4 : 0); i++) {
      await p.locator('.sampleWalk summary').click()
      await p.getByRole('button', { name: '创建西湖示例行程' }).click()
      await p.locator('.planner').waitFor()
      await go('/trips')
    }
    await go('/me')
    const books = p.locator('.compact .books')
    await books.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await p.waitForTimeout(980)
    assert(await books.evaluate((e) => e.scrollWidth > e.clientWidth))
    assert(
      await p.evaluate(
        () =>
          document.querySelector('.personalShelf').getBoundingClientRect().top >=
          document.querySelector('.myLibrary').getBoundingClientRect().bottom - 1,
      ),
    )
    const rect = await books.boundingBox()
    const base = await p.evaluate(() => scrollY)
    await p.mouse.move(rect.x + 64, rect.y + 80)
    if (width > 800) await p.mouse.wheel(0, 148)
    else {
      const dev = await p.context().newCDPSession(p)
      const touch = (type, x) =>
        dev.send('Input.dispatchTouchEvent', { type, touchPoints: x ? [{ x, y: rect.y + 72 }] : [] })
      await touch('touchStart', 280)
      for (let x = 270; x > 85; x -= 12) {
        await touch('touchMove', x)
        await p.waitForTimeout(20)
      }
      await touch('touchEnd')
    }
    await p.waitForTimeout(230)
    assert(await books.evaluate((e) => e.scrollLeft > 30))
    assert(Math.abs((await p.evaluate(() => scrollY)) - base) < 4)
    assert.equal(await p.locator('.moving.scrollHint').count(), 0)
    await shot('books')
    await books.evaluate((e) => (e.scrollLeft = e.scrollWidth))
    await p.waitForTimeout(300)
    await p.mouse.wheel(0, 140)
    await p.waitForTimeout(220)
    if (
      base + rect.height <
      (await p.evaluate(() => document.documentElement.scrollHeight - innerHeight))
    )
      assert((await p.evaluate(() => scrollY)) > base)
    console.log('PASS', width, 'shelf order, horizontal ' + (width > 800 ? 'wheel' : 'touch'))
    await go('/places/sea')
    const rail = p.locator('.spotRail')
    assert(
      await rail.evaluate((el) =>
        Array.from(el.children).every(
          (n) => getComputedStyle(n).whiteSpace === 'nowrap' && n.offsetWidth >= 44,
        ),
      ),
    )
    await rail.evaluate((e) => {
      e.style.maxWidth = '150px'
      e.scrollIntoView({ block: 'center' })
    })
    await p.waitForTimeout(850)
    await rail.hover()
    await p.mouse.wheel(0, 80)
    await p.waitForTimeout(170)
    assert(await rail.evaluate((e) => e.scrollLeft > 0))
    assert.equal(await p.locator('.scrollHint.moving').count(), 1)
    await p.waitForTimeout(900)
    assert.equal(await p.locator('.scrollHint.moving').count(), 0)
    await p.mouse.wheel(0, 530)
    await p.waitForTimeout(120)
    const y = await p.evaluate(() => scrollY)
    await p.mouse.wheel(0, 90)
    await p.waitForTimeout(200)
    assert((await p.evaluate(() => scrollY)) > y)
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0)
    console.log('PASS', width, 'spot nowrap, wheel, indicator idle, boundary released')
    await p.close()
  }
  assert.deepEqual(errors, [])
} finally {
  await b.close()
}
