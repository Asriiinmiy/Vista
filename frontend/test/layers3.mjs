import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const b = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
const errors = []
try {
  await Promise.all(
    [
      [390, 844],
      [1440, 900],
      [360, 800],
      [1024, 768],
    ].map(async ([width, height]) => {
      const p = await b.newPage({ viewport: { width, height }, locale: 'zh-CN', hasTouch: width < 800 })
      p.on('pageerror', (e) => errors.push([width, e.message]))
      p.setDefaultTimeout(5500)
      await p.clock.setFixedTime(new Date('2026-12-16T09:40:00+08:00'))
      const go = async (path) => {
        await p.goto('http://127.0.0.1:5173' + path)
        await p.locator('main>*').first().waitFor({ state: 'attached' })
      }
      const click = (name) => p.getByRole('button', { name, exact: true }).first().click()
      const shot = async (name) => {
        await p.waitForTimeout(410)
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), width)
        await p.screenshot({ path: '../docs/ui/review3-check/' + name + '-' + width + '.png' })
      }
      const attempt = async (name, fn) => {
        try {
          await fn()
          console.log(width, name, 'pass')
        } catch (e) {
          errors.push([width, name, e.message.slice(0, 130)])
          await shot('failed-' + name)
        }
      }
      await attempt('hotel', async () => {
        await go('/trips/yunnan')
        await click('添加安排')
        await click('住宿')
        await p.locator('.editor').waitFor()
        await shot('hotel')
        await p.getByLabel('入住日期', { exact: true }).click()
        await p.locator('.vistaCalendar').waitFor()
        await shot('overnight')
        await p.keyboard.press('Escape')
        assert(await p.locator('.editor').isVisible())
      })
      await attempt('trip-menu', async () => {
        await go('/trips/yunnan')
        await click('行程菜单')
        await shot('trip-menu')
        await click('分享行程')
        await p.locator('dialog').first().waitFor()
        await shot('trip-share')
        await p.keyboard.press('Escape')
      })
      await attempt('photo', async () => {
        await go('/places/lake')
        await click('放大图片')
        const viewer = p.locator('dialog.zoomView')
        await viewer.waitFor()
        const before = await viewer.getAttribute('aria-label')
        await p.keyboard.press('ArrowRight')
        await p.waitForTimeout(380)
        assert.notEqual(await viewer.getAttribute('aria-label'), before)
        await shot('gallery')
        await click('关闭图片')
        await click('看备选')
        await p.locator('dialog').first().waitFor()
        await shot('alternatives')
        await p.keyboard.press('Escape')
        await click('出行参考')
        await p.locator('dialog').first().waitFor()
        await shot('guide')
        await p.keyboard.press('Escape')
      })
      await attempt('privacy', async () => {
        await go('/settings/privacy')
        const toggle = p.getByRole('switch').first()
        const previous = await toggle.getAttribute('aria-checked')
        await toggle.click()
        await p.reload()
        await p.locator('main>*').first().waitFor()
        assert.notEqual(await toggle.getAttribute('aria-checked'), previous)
        await p.locator('button.prefRow').first().click()
        await shot('block')
        await p.keyboard.press('Escape')
      })
      await attempt('account', async () => {
        await go('/settings/account')
        await click('创建账号')
        await shot('register')
        await go('/settings/account')
        await click('忘记密码')
        await shot('recover')
      })
      await attempt('slow', async () => {
        await p.route('**/p/*.webp', async (r) => {
          await new Promise((done) => setTimeout(done, 900))
          await r.continue()
        })
        await go('/places/lake')
        await p.locator('.sceneActions').waitFor()
        await shot('slow')
        await p.waitForTimeout(1100)
        await shot('loaded')
      })
      await p.close()
    }),
  )
  console.log(JSON.stringify(errors))
  assert.deepEqual(errors, [])
} finally {
  await b.close()
}
