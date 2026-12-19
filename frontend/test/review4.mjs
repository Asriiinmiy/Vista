import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const dir = '../docs/ui/review4-' + process.argv[2]
const b = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
const errors = []
try {
  for (const width of process.argv.slice(3).map(Number)) {
    const p = await b.newPage({
      viewport: {
        width,
        height:
          width == 320
            ? 720
            : width == 390
              ? 844
              : width == 768
                ? 1024
                : width == 1024
                  ? 768
                  : width > 1500
                    ? 1080
                    : 900,
      },
      hasTouch: width < 800,
      locale: 'zh-CN',
    })
    p.on('pageerror', (e) => {
      console.log('error', width, e.message)
      errors.push([width, e.message])
    })
    p.setDefaultTimeout(15000)
    await p.clock.setFixedTime(new Date('2026-12-16T09:40:00+08:00'))
    const go = async (path) => {
      await p.goto('http://127.0.0.1:5173' + path)
      await p.locator('main>*').first().waitFor({ state: 'attached' })
    }
    const shot = async (name, fullPage = false) => {
      await p.waitForTimeout(430)
      const extra = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
      if (extra > 0) errors.push([name, width, extra])
      await p.screenshot({ path: dir + '/' + name + '-' + width + '.png', fullPage })
    }
    for (const [name, path] of Object.entries({
      trips: '/trips',
      me: '/me',
      sea: '/places/sea',
      lake: '/places/lake',
      feed: '/discover',
    })) {
      await go(path)
      await shot(name, name !== 'trips')
      if (name === 'trips' && width > 860)
        assert(
          await p
            .locator('.tripAlbums')
            .evaluate((n) => n.offsetWidth >= n.parentElement.clientWidth - 1),
        )
      if (name === 'sea')
        assert(
          await p
            .locator('.spotRail button')
            .evaluateAll((nodes) => nodes.every((n) => n.offsetHeight === 44 && n.offsetWidth >= 44)),
        )
      if (name === 'sea')
        console.log(
          'spot',
          width,
          await p
            .locator('.spotRail button')
            .evaluateAll((nodes) => nodes.map((n) => [n.innerText, n.getBoundingClientRect().height])),
        )
      if (name === 'feed') console.log('feed', width, await p.locator('.community .post').count())
    }
    await go('/trips')
    await p.locator('.sampleWalk summary').click()
    await p.getByRole('button', { name: '创建西湖示例行程' }).click()
    await p.locator('.planner').waitFor()
    await shot('map')
    assert(
      await p.locator('.plannerTop .back').evaluate((n) => {
        const a = n.getBoundingClientRect(),
          b = n.querySelector('svg').getBoundingClientRect()
        return (
          Math.abs(a.left + a.width / 2 - b.left - b.width / 2) < 1 &&
          Math.abs(a.top + a.height / 2 - b.top - b.height / 2) < 1 &&
          a.width >= 44 &&
          b.width <= 20
        )
      }),
    )
    console.log(
      'back',
      width,
      await p.locator('.plannerTop .back').evaluate((n) => {
        const b = n.getBoundingClientRect(),
          i = n.querySelector('svg').getBoundingClientRect()
        return [i.x + i.width / 2 - b.x - b.width / 2, b.width, i.width]
      }),
    )
    if (process.argv[2] !== 'before') {
      await go('/places/lake/related')
      await shot('related')
    }
    await p.close()
  }
  console.log(errors)
  assert.deepEqual(errors, [])
} finally {
  await b.close()
}
