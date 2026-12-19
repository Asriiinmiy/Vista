import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
const dir = '../docs/ui/details'
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
const errors = []
try {
  for (const width of [390, 1440, 360, 1024]) {
    const mobile = width < 800
    const p = await browser.newPage({
      viewport: { width, height: { 390: 844, 1440: 900, 360: 800, 1024: 768 }[width] },
      locale: 'zh-CN',
      hasTouch: mobile,
      isMobile: mobile,
    })
    p.setDefaultTimeout(17000)
    await p.clock.setFixedTime(new Date('2026-12-13T09:40:00+08:00'))
    p.on('dialog', (d) => d.accept())
    p.on('pageerror', (err) => errors.push(err.message))
    p.on('console', (m) => {
      if (['warning', 'error'].includes(m.type())) errors.push(m.text().slice(0, 160))
    })
    const go = async (path) => {
      await p.goto((process.env.BASE_URL || 'http://127.0.0.1:5173') + path)
      await p.locator('main>*').first().waitFor({ state: 'attached' })
    }
    const click = (name) => p.getByRole('button', { name, exact: true }).first().click()
    const see = (text) => p.getByText(text, { exact: false }).first().waitFor()
    const snap = async (name, delay = 230) => {
      await p.waitForTimeout(delay)
      const w = await p.evaluate(async () => {
        await document.fonts.ready
        await Promise.all(
          [...document.images]
            .filter((i) => i.src && i.getBoundingClientRect().top < innerHeight && i.offsetWidth)
            .map((i) => i.decode()),
        )
        return document.documentElement.scrollWidth
      })
      assert.ok(w <= width, name + ' overflows at ' + width + 'px')
      await p.screenshot({ path: dir + '/' + name + '-' + width + '.png' })
    }
    const cdp = await p.context().newCDPSession(p)
    async function drag(locator, dx, dy = 0) {
      const box = await p.locator(locator).boundingBox()
      const x = box.x + box.width / 2 - dx / 2,
        y = box.y + box.height / 2 - dy / 2
      if (mobile) {
        const point = async (type, k) =>
          cdp.send('Input.dispatchTouchEvent', {
            type,
            touchPoints: type === 'touchEnd' ? [] : [{ x: x + dx * k, y: y + dy * k }],
          })
        await point('touchStart', 0)
        for (let i = 1; i <= 6; i++) await point('touchMove', i / 6)
        await point('touchEnd', 1)
      } else {
        await p.mouse.move(x, y)
        await p.mouse.down()
        await p.mouse.move(x + dx, y + dy, { steps: 7 })
        await p.mouse.up()
      }
    }
    try {
      await go('/notes/n4')
      await p.waitForFunction(
        () =>
          document.querySelectorAll('.gallery img').length === 2 &&
          [...document.querySelectorAll('.gallery img')].every((img) => img.naturalWidth > 1),
      )
      const counter = p.locator('.storyPhotos section .counter')
      await p.waitForFunction(() => getComputedStyle(document.querySelector('.counter')).opacity === '1')
      await snap('note', 50)
      assert.match(await counter.innerText(), /1\s*\/\s*2/)
      await p.waitForFunction(() => getComputedStyle(document.querySelector('.counter')).opacity === '0')
      await p.evaluate(() => {
        window.changeLog = []
        document.querySelector('section.gallery').addEventListener('transitionrun', (e) => {
          if (e.target.classList.contains('frame')) window.changeLog.push(e.propertyName)
        })
      })
      await drag('.gallery .canvas', -150)
      await p.locator('section.gallery .counter.counting').waitFor()
      assert.match(await counter.innerText(), /2\s*\/\s*2/)
      assert.equal(await p.locator('dialog').count(), 0)
      await p.waitForFunction(() => window.changeLog.includes('filter'))
      const running = await p.evaluate(() => window.changeLog)
      assert.ok(running.includes('filter') && running.includes('opacity'), running.join(','))
      await snap('switch', 535)
      await p.waitForFunction(() => getComputedStyle(document.querySelector('.counter')).opacity === '0')
      await drag('section.gallery .canvas', 150)
      await p.locator('section.gallery .counter.counting').waitFor()
      assert.match(await counter.innerText(), /1\s*\/\s*2/)
      if (mobile) {
        await drag('section.gallery .canvas', -12, -115)
        await p.waitForTimeout(320)
        assert.match(await counter.innerText(), /1\s*\/\s*2/)
        assert.ok(await p.evaluate(() => scrollY > 0))
        await p.evaluate(() => window.scrollTo(0, 0))
      }
      await click('放大图片')
      await p.locator('dialog.zoomView').waitFor()
      await p.keyboard.press('ArrowRight')
      await p.locator('dialog .counter').filter({ hasText: '2 / 2' }).waitFor()
      await p.keyboard.press('Escape')
      await p.locator('dialog').waitFor({ state: 'detached' })
      assert.match(await counter.innerText(), /2\s*\/\s*2/)
      await p.emulateMedia({ reducedMotion: 'reduce' })
      await p.locator('section .canvas').focus()
      await p.keyboard.press('ArrowLeft')
      await p.locator('.counter').filter({ hasText: '1 / 2' }).waitFor()
      assert.equal(
        await p.locator('.frame').evaluateAll((els) => els.flatMap((el) => el.getAnimations()).length),
        0,
      )
      await p.evaluate(() => {
        const data = JSON.parse(localStorage.getItem('Vista:v1'))
        data.posts.find((x) => x.id === 'n4').images = ['woods']
        data.observations[0].images = ['blue', 'door', 'lake']
        data.messages = []
        localStorage.setItem('Vista:v1', JSON.stringify(data))
      })
      await go('/notes/n4')
      await p.locator('.canvas').waitFor()
      assert.equal(await p.locator('.gallery .counter,.gallery .turn').count(), 0)
      await go('/places/lake')
      await p.getByRole('button', { name: '放大第 2 张景点示意图' }).click()
      await see('景点示意图')
      await p.locator('dialog .counter').filter({ hasText: '2 / 3' }).waitFor()
      await p.keyboard.press('ArrowLeft')
      await p.locator('dialog .counter').filter({ hasText: '1 / 3' }).waitFor()
      await p.keyboard.press('Escape')
      await p.evaluate(() => {
        const db = JSON.parse(localStorage.getItem('Vista:v1'))
        db.observations = []
        localStorage.setItem('Vista:v1', JSON.stringify(db))
      })
      await go('/discover')
      await see('风景还在路上～')
      await snap('quiet-home')
      await go('/places/lake')
      await see('风景还在路上～')
      await snap('quiet-place')
      await click('查看近 24 小时')
      await see('近 24 小时')
      await go('/me')
      await see('留住下一站的灵感')
      await snap('profile')
      await click('我的发布')
      await see('你的第一篇分享')
      await p.locator('.mailbox').click()
      await see('信箱里静悄悄的')
      await snap('mail')
      await go('/me')
      await p.locator('main a[href="/journals"]').first().click()
      await p.locator('a[href="/journals/baisha"]').click()
      await p.locator('.heroPrint').click()
      await p.locator('dialog .frame.current img').waitFor()
      await drag('dialog .canvas', -140)
      await p.locator('dialog .counter').filter({ hasText: '2 / 3' }).waitFor()
      await snap('journal-gallery')
      await p.keyboard.press('Escape')
      await see('07:18')
      await click('搜索')
      await p.locator('dialog input').fill('突然下雪今天')
      await see('没有匹配结果')
      assert.equal(await p.locator('dialog h3').count(), 0)
      await click('清空搜索')
      assert.equal(await p.locator('dialog h3').count(), 2)
      console.log(width, 'PASS swipe, page, zoom, motion, empty views, icons, search')
    } catch (e) {
      console.error(p.url(), (await p.locator('body').innerText()).slice(0, 260), errors)
      throw e
    } finally {
      await p.close()
    }
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
