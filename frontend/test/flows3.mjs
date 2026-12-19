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
      [768, 1024],
      [1024, 768],
      [360, 800],
    ].map(async ([width, height]) => {
      const p = await b.newPage({ viewport: { width, height }, locale: 'zh-CN', hasTouch: width < 800 })
      p.setDefaultTimeout(15000)
      await p.clock.setFixedTime(new Date('2026-12-16T09:40:00+08:00'))
      p.on('dialog', (d) => d.accept())
      p.on('pageerror', (e) => errors.push(String(e)))
      p.on('console', (m) => {
        if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text().slice(0, 140))
      })
      const go = async (path) => {
        console.log(width, path)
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
              .map((i) =>
                Promise.race([i.decode().catch(() => null), new Promise((r) => setTimeout(r, 900))]),
              ),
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

      const button = (name) => p.getByRole('button', { name, exact: true }).first()
      const step = async (n, fn) => {
        try {
          await fn()
          console.log(width, n, 'pass')
        } catch (e) {
          errors.push([width, n, e.message.slice(0, 200)])
          console.log(width, n, e.message.slice(0, 160))
          await snap('error-' + n)
        }
      }
      await step('plan', async () => {
        await go('/trips')
        await click('新建行程')
        await snap('calendar')
        await click('2026-12-18')
        await p
          .locator('.range p')
          .filter({ hasText: /2026-12-18\s+当天往返/ })
          .waitFor()
        await click('2026-12-20')
        await p
          .getByText(/3 天 2 夜/)
          .first()
          .waitFor()
        await click('开始规划')
        await p.waitForURL('**/trips/*')
        await snap('empty')
        await click('添加安排')
        await snap('add')
        await p.locator('dialog [aria-label="搜索地点"]').fill('断桥')
        await p.locator('dialog [aria-label="选择断桥残雪"]').click()
        await p.locator('dialog').waitFor({ state: 'hidden' })
        await click('添加安排')
        await p.locator('dialog [aria-label="搜索地点"]').fill('平湖')
        await p.locator('dialog [aria-label="选择平湖秋月"]').click()
        await p.locator('.segment').first().waitFor()
        await snap('route')
        if (width <= 800) {
          const grip = p.locator('.grip')
          const drag = async (dy) => {
            const r = await grip.boundingBox()
            await p.mouse.move(r.x + 100, r.y + 12)
            await p.mouse.down()
            await p.mouse.move(r.x + 100, r.y + dy, { steps: 12 })
            await p.mouse.up()
            await p.waitForTimeout(400)
          }
          await drag(255)
          await p.locator('.folded').waitFor()
          await snap('fold')
          await drag(-550)
          await snap('expand')
          await drag(270)
          await p.locator('.grip').waitFor()
        }
        await p.locator('[aria-label*="定位第 2 站"]').first().click()
        await p.locator('.picked').filter({ hasText: '平湖秋月' }).waitFor()
        await p.locator('.days button').filter({ hasText: '12.19' }).click()
        await p.locator('.days button').filter({ hasText: '12.18' }).click()
        await p.locator('.picked').filter({ hasText: '平湖秋月' }).waitFor()
        await click('编辑')
        await button('下移').click()
        await p.waitForTimeout(250)
        if (!(await p.locator('.nodeTitle').first().innerText()).includes('平湖秋月'))
          throw Error('swap')
        await click('完成')
        await p.locator('.segment').first().click()
        await snap('transfer')
        await p.keyboard.press('Escape')
        await click('编辑')
        await p.locator('label').filter({ hasText: '断桥残雪' }).first().click()
        await click('移动选中项')
        await click('2026-12-19')
        await p.locator('.days .on').filter({ hasText: '12.19' }).waitFor()
        await p.locator('.nodeTitle').filter({ hasText: '断桥残雪' }).waitFor()
        await snap('moved')
        await click('撤销')
        await p.locator('.days button').filter({ hasText: '12.18' }).click()
        await p.locator('.nodeTitle').nth(1).waitFor()
      })
      await step('place', async () => {
        await go('/places/hz-bridge')
        await snap('destination')
        await click('放大地图')
        await snap('large-map')
        await p.keyboard.press('Escape')
        await click('我在现场')
        await snap('verify')
        await click('核验本次位置')
        await p.keyboard.press('Escape')
        await click('记一笔')
        await p.getByLabel('手帐正文').fill('下过雨的白堤，风里有青草的气息。')
        await snap('editor')
        await click('贴便签')
        await p.getByPlaceholder('写在便签上…').fill('风从东边来')
        await snap('memo')
        const files = p.getByLabel('选择照片', { exact: true })
        await files.setInputFiles(Array.from({ length: 10 }, () => 'public/p/lake.webp'))
        await p.getByText(/每笔最多 9 张照片/).waitFor()
        await files.setInputFiles('public/p/lake.webp')
        await p.locator('dialog.quickJournal img').first().waitFor()
        await snap('photo-note')
        await click('保存到手帐')
        await p.waitForURL('**/journals/**')
        await p.getByText('风从东边来').first().waitFor()
        await p
          .getByText(/断桥残雪/)
          .first()
          .waitFor()
        await snap('saved')
      })
      await step('mates', async () => {
        await go('/mates')
        await click('发布招募')
        await snap('recruit')
        await click('增加人数')
        await click('预览招募')
        await p.locator('dialog').getByText(/3人/).first().waitFor()
        await snap('recruit-preview')
        await click('返回修改')
        await click('预览招募')
        await p.getByRole('dialog').getByRole('button', { name: '发布招募' }).click()
        await p.waitForURL('**/mates/*')
      })
      await step('search', async () => {
        await go('/discover')
        await click('搜索')
        await p.getByLabel('搜索地点、分享或话题').fill('杭州')
        await snap('search')
        await p.keyboard.press('Escape')
        await click('发布')
        await snap('publish')
      })
      await step('sample', async () => {
        await go('/trips')
        await p.locator('.sampleWalk summary').click()
        await click('创建西湖示例行程')
        await p.locator('.planner').waitFor()
        await snap('sample')
      })
      await p.close()
    }),
  )
  console.log(JSON.stringify(errors))
  if (errors.length) process.exitCode = 1
} finally {
  await b.close()
}
