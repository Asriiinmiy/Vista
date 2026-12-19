import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
const base = process.env.BASE_URL || 'http://127.0.0.1:5173'
const errors = []
try {
  for (const width of [390, 1440, 360, 768]) {
    const narrow = width <= 860
    const p = await browser.newPage({
      viewport: { width, height: width === 360 ? 740 : width === 390 ? 844 : 900 },
      hasTouch: narrow,
      isMobile: narrow,
      locale: 'zh-CN',
    })
    await p.clock.setFixedTime(new Date('2026-12-14T09:40:00+08:00'))
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('console', (m) => {
      if (['error', 'warning'].includes(m.type())) errors.push(m.text().slice(0, 200))
    })
    p.setDefaultTimeout(12000)
    const nav = p.locator(narrow ? '.bottom' : 'header')
    const action = async (target) => (narrow ? target.tap() : target.click())
    const snap = async (name) => {
      await p.waitForTimeout(550)
      await p.evaluate(() => document.fonts.ready)
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name)
      await p.screenshot({ path: '../docs/ui/glass/' + name + '-' + width + '.png' })
    }
    await p.goto(base + '/discover')
    await p.locator('.hero img').waitFor()
    await p.waitForFunction(() =>
      getComputedStyle(document.querySelector('.slides button')).backdropFilter.includes(
        'liquid-glass-lens',
      ),
    )
    if (narrow)
      await p.waitForFunction(() =>
        getComputedStyle(document.querySelector('.bottom')).backdropFilter.includes('liquid-glass-lens'),
      )
    await snap('home')
    await action(p.getByRole('button', { name: '下一个专题' }))
    await p.locator('.hero.snow img[src$="/snow.webp"]').waitFor()
    await p.locator('.hero .landscape-leave-active').waitFor({ state: 'detached' })
    assert.equal(await p.locator('.hero img').count(), 1)
    await snap('snow')
    await p.evaluate(() =>
      window.scrollTo(
        0,
        document.querySelector('.community').getBoundingClientRect().top -
          document.querySelector('header').offsetHeight -
          10,
      ),
    )
    await snap('feed')
    await action(p.locator('.save').first())
    assert.equal(await p.locator('.save').first().getAttribute('aria-pressed'), 'true')
    for (const [path, name] of [
      ['mates', '找搭子'],
      ['trips', narrow ? '行程' : '我的旅行'],
      ['me', '我的'],
      ['discover', '发现'],
    ]) {
      const target = nav.getByRole(narrow ? 'button' : 'link', { name, exact: true })
      await action(target)
      await p.waitForURL('**/' + path)
      await p.locator('main>*').first().waitFor({ state: 'attached' })
      assert.equal(await p.locator('.back').count(), 0)
      if (narrow) assert.equal(await nav.locator('[aria-current=page]').count(), 1)
      await snap('tab-' + path)
      if (path === 'trips') {
        await action(p.locator('.tripIndex article a').first())
        await p.locator('.tripHeading').waitFor()
        assert.equal(await p.locator('.back:visible').count(), 1)
        if (narrow) assert.ok(await p.locator('header .back').isVisible())
        await action(p.locator('.back'))
        await p.waitForURL('**/trips')
      }
    }
    if (narrow) {
      await action(nav.getByRole('button', { name: '发布' }))
      await p.locator('.publishMenu').waitFor()
      assert.equal(new URL(p.url()).pathname, '/discover')
      await p.keyboard.press('Escape')
      await action(p.locator('.quick a').first())
      await p.waitForURL('**/places')
      await action(p.locator('header .back'))
      await p.waitForURL('**/discover')
      await p.evaluate(() => window.scrollTo(0, 500))
      await action(nav.getByRole('button', { name: '发现' }))
      await p.waitForFunction(() => scrollY === 0)
    }
    await p.goto(base + '/settings/display')
    const slider = p.getByRole('slider', { name: '浅色玻璃' })
    await slider.waitFor()
    await snap('appearance')
    await slider.press('Home')
    await p.waitForFunction(() => document.documentElement.style.getPropertyValue('--l-k') === '0')
    await p.getByRole('slider', { name: '深色玻璃' }).press('End')
    await p.reload()
    await p.waitForFunction(
      () =>
        document.documentElement.style.getPropertyValue('--l-k') === '0' &&
        document.documentElement.style.getPropertyValue('--d-k') === '1.5',
    )
    await action(p.getByRole('button', { name: '恢复默认浓度' }))
    await p.waitForFunction(() => document.documentElement.style.getPropertyValue('--d-k') === '1')
    await p.goto(base + '/notes/n4')
    await p.locator('.storyPage').waitFor()
    await snap('detail')
    if (narrow) {
      const trigger = p.getByRole('button', { name: '发布', exact: true })
      assert.equal(await trigger.count(), 1)
      await action(trigger)
      await p.locator('.publishMenu').waitFor()
      await p.keyboard.press('Escape')
    }
    assert.equal(await p.locator('.bottom').isVisible(), false)
    if (narrow) assert.ok(await p.locator('header .back').isVisible())
    await action(p.locator('.back'))
    await p.waitForURL('**/discover')
    const cdp = await p.context().newCDPSession(p)
    await cdp.send('Emulation.setEmulatedMedia', {
      features: [
        { name: 'prefers-reduced-transparency', value: 'reduce' },
        { name: 'prefers-reduced-motion', value: 'reduce' },
      ],
    })
    await p.waitForFunction(
      () => getComputedStyle(document.querySelector('.slides button')).backdropFilter === 'none',
    )
    assert.equal(
      await p.locator('.tabLens').evaluate((e) => getComputedStyle(e).transitionDuration),
      '0s',
    )
    await snap('solid')
    console.log(width, 'PASS tabs, detail, glass, preferences, reduced transparency & motion')
    await p.close()
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
