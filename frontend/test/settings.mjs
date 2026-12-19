import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { accept } from './controls.mjs'
const b = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
const errors = []
try {
  for (const width of [390, 1440, 360, 768]) {
    const p = await b.newPage({
      viewport: { width, height: width === 360 ? 740 : width === 390 ? 844 : 900 },
      locale: 'zh-CN',
      hasTouch: width <= 768,
      isMobile: width <= 768,
    })
    p.setDefaultTimeout(8500)
    await p.clock.setFixedTime(new Date('2026-12-14T09:40:00+08:00'))
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('console', (m) => {
      if (['warning', 'error'].includes(m.type())) errors.push(m.text().slice(0, 250))
    })
    const go = async (path) => {
      await p.goto((process.env.BASE_URL || 'http://127.0.0.1:5173') + path)
      await p.locator('main>*').first().waitFor({ state: 'attached' })
      assert.equal(await p.locator('header a[href*="journal"],select,datalist').count(), 0)
      const root =
        ['/discover', '/me', '/mates', '/trips'].includes(path) || (path === '/places' && width > 860)
      assert.equal(await p.locator('.back:visible').count(), Number(!root), path)
    }
    const click = (name) => p.getByRole('button', { name, exact: true }).first().click()
    const link = (name) => p.getByRole('link', { name, exact: true }).first().click()
    const snap = async (name, fullPage = false) => {
      await p.waitForTimeout(380)
      await p.evaluate(() => document.fonts.ready)
      assert.ok(
        await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        name + ' overflow',
      )
      await p.screenshot({
        path: '../docs/ui/settings/' + name + '-' + width + '.png',
        fullPage,
        style: fullPage ? '.bottom.mobile{display:none!important}' : '',
      })
    }
    try {
      await go('/places')
      await go('/trips')
      await go('/me')
      await snap('me', true)
      await link('设置')
      await p.locator('.prefLinks').waitFor()
      await snap('settings')
      await link('账号管理')
      await p.locator('.preferences button.prefRow').first().waitFor()
      await snap('account')
      await click('返回')
      await link('隐私与屏蔽')
      await p.getByRole('switch').click()
      await p.locator('button.prefRow').first().click()
      await snap('privacy')
      await click('返回')
      await click('返回')
      await p.locator('main a[href="/journals"]').waitFor()
      assert.equal(await p.locator('.personalShelf .books').count(), 0)
      await go('/mates')
      await snap('mates')
      await p.locator('.vistaDate input').click()
      await p.locator('.vistaCalendar').waitFor()
      await snap('calendar')
      await p.locator('.p-datepicker-day:not(.p-disabled)').first().click()
      assert.ok(await p.locator('.vistaDate input').inputValue())
      await p.getByRole('combobox', { name: '目的地' }).click()
      await p.getByRole('listbox').waitFor()
      await snap('places')
      await p.keyboard.press('Escape')
      await go('/trips/yunnan')
      await click('添加安排')
      await p.getByRole('combobox', { name: '安排类型' }).click()
      await p.getByRole('listbox').waitFor()
      await snap('picker')
      await p.getByRole('option', { name: '住宿', exact: true }).click()
      await p.getByLabel('入住日期', { exact: true }).click()
      await p.locator('dialog .vistaCalendar').waitFor()
      await snap('hotel')
      await p.keyboard.press('Escape')
      assert.ok(await p.locator('.editor').isVisible())
      await go('/journals/baisha')
      await click('记一笔')
      await p.getByRole('combobox', { name: '归入手帐' }).click()
      await p.getByRole('listbox').waitFor()
      await snap('quick')
      await p.keyboard.press('Escape')
      await p.getByLabel('发生时间', { exact: true }).click()
      await p.locator('.p-datepicker-time-picker').waitFor()
      await snap('time')
      if (width === 390) {
        await go('/settings/profile')
        await p.getByLabel('昵称').fill('山间来客')
        await click('返回')
        await click('取消')
        assert.equal(await p.getByLabel('昵称').inputValue(), '山间来客')
        await p.getByLabel('个人简介').fill('看山，也看海。')
        await click('保存资料')
        await p.waitForURL('**/settings')
        await go('/me')
        await p.getByRole('heading', { name: '山间来客' }).waitFor()
        await go('/settings/interests')
        await click('喜欢攻略')
        await go('/discover')
        await p.locator('.post').first().waitFor()
        const ids = await p
          .locator('.post')
          .evaluateAll((ns) =>
            ns.map((n) => n.getAttribute('href') || n.querySelector('a')?.getAttribute('href')),
          )
        const state = await p.evaluate(() => JSON.parse(localStorage.getItem('Vista:v1')))
        assert.ok(ids.every((id) => state.posts.find((x) => id.endsWith('/' + x.id)).author !== 'b'))
        assert.equal(state.posts.find((x) => ids[0].endsWith('/' + x.id)).theme, '攻略')
        await go('/settings/notifications')
        await p.getByRole('switch', { name: '未读消息红点' }).click()
        await p.reload()
        await p.locator('.preferences').waitFor()
        assert.equal(await p.locator('.mailbox b').count(), 0)
        await go('/settings/account')
        await click('添加本机账号')
        await p.getByLabel('新账号昵称').fill('旅人甲')
        await click('创建并切换')
        await p.locator('.prefRow:disabled').filter({ hasText: '旅人甲' }).waitFor()
        await p.locator('.prefRow').filter({ hasText: '山间来客' }).click()
        await click('取消')
        await p.locator('.prefRow:disabled').filter({ hasText: '旅人甲' }).waitFor()
        await p.locator('.prefRow').filter({ hasText: '山间来客' }).click()
        await accept(p)
        await p.locator('.prefRow:disabled').filter({ hasText: '山间来客' }).waitFor()
        for (const path of [
          '/places',
          '/places/lake',
          '/notes/n4',
          '/mates/m0',
          '/groups/m0',
          '/inbox',
          '/assistant',
          '/journals',
          '/journals/missing',
          '/settings/demo',
        ]) {
          await go(path)
          await click('返回')
          await p.waitForURL((url) => url.pathname !== path)
        }
      }
      console.log(width, 'PASS navigation, account, calendar, overlay, hand journal, settings')
    } catch (e) {
      console.error(p.url(), errors, (await p.locator('body').innerText()).slice(-480))
      await snap('failure')
      throw e
    } finally {
      await p.close()
    }
  }
  assert.deepEqual(errors, [])
} finally {
  await b.close()
}
