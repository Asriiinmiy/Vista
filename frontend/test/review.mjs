import { choose, accept } from './controls.mjs'
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
const phase = process.argv[2] || 'after',
  dir = '../docs/ui/' + phase
mkdirSync(dir, { recursive: true })
const b = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
const errors = []
try {
  await Promise.all(
    [
      [1440, 900],
      [390, 844],
      [1024, 768],
      [360, 800],
    ].map(async ([width, height]) => {
      const p = await b.newPage({ viewport: { width, height }, locale: 'zh-CN', hasTouch: width < 800 })
      p.setDefaultTimeout(25000)
      await p.clock.setFixedTime(new Date('2026-12-13T09:40:00+08:00'))
      p.on('dialog', (d) => d.accept())
      p.on('pageerror', (e) => errors.push(String(e)))
      p.on('console', (m) => {
        if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text().slice(0, 140))
      })
      const go = async (path) => {
        await p.goto((process.env.BASE_URL || 'http://127.0.0.1:5173') + path)
        await p.locator('main > *').first().waitFor({ state: 'attached' })
      }
      const click = async (name) => p.getByRole('button', { name, exact: true }).first().click()
      async function snap(name) {
        await p.waitForTimeout(290)
        const info = await p.evaluate(async () => {
          window.scrollTo(0, 0)
          await document.fonts.ready
          await Promise.all(
            [...document.images]
              .filter((i) => i.offsetWidth > 0 && i.getBoundingClientRect().top < innerHeight)
              .map((i) => i.decode().catch(() => null)),
          )
          return [
            document.documentElement.scrollWidth,
            [...document.querySelectorAll('button,a')].filter(
              (e) => e.offsetWidth > 0 && (e.offsetWidth < 44 || e.offsetHeight < 44),
            ).length,
          ]
        })
        if (info[0] > width) errors.push([width, name, ...info])
        await p.screenshot({ path: dir + '/' + name + '-' + width + '.png' })
        if (width === 390) console.log(name, ...info)
      }
      await go('/discover')
      await snap('discover')
      await click('搜索')
      await snap('search')
      await p.keyboard.press('Escape')
      await click('发布')
      await snap('publish')
      await p.keyboard.press('Escape')
      for (const [n, u] of Object.entries({
        places: '/places',
        place: '/places/lake',
        note: '/notes/n4',
        mates: '/mates',
        mate: '/mates/m0',
        group: '/groups/m0',
        trips: '/trips',
        assistant: '/assistant',
        me: '/me',
        inbox: '/inbox',
        change: '/assistant?place=lake',
      })) {
        await go(u)
        if (n === 'change') await p.locator('.change').waitFor()
        await snap(n)
      }
      await go('/settings/demo')
      await click('列车 08:59')
      await accept(p)
      await p.waitForURL('**/trips/yunnan**')
      if (width <= 1100) await click('关闭')
      await snap('trip')
      await click('添加安排')
      await choose(p, '安排类型', '住宿')
      await p.getByLabel('酒店或民宿名称').fill('湖畔山居')
      await p.locator('dialog').evaluate((e) => (e.scrollTop = 0))
      await snap('hotel')
      await p.keyboard.press('Escape')
      if (phase !== 'before') {
        await go('/settings/demo')
        await click('恢复真实时间')
        await go('/journals')
        await snap('covers')
        await p.locator('a[href*="baisha"]').first().click()
        await p.locator('.spread').waitFor()
        await snap('journal')
        await p.screenshot({
          path: dir + '/spread-' + width + '.png',
          fullPage: true,
          style: '.bottom.mobile {display:none!important}',
        })
        await click('记一笔')
        await p.locator('.quickJournal').waitFor()
        await snap('editor')
      }
      console.log(width, 'done')
      await p.close()
    }),
  )
} finally {
  console.log(errors)
  await b.close()
}
if (errors.length) process.exitCode = 1
