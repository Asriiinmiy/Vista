import { choose, accept } from './controls.mjs'
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const dir = '../docs/screens'
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
const base = process.env.BASE_URL || 'http://127.0.0.1:5173'
const errors = []
try {
  const p = await browser.newPage({ locale: 'zh-CN' })
  p.on('dialog', (d) => d.accept())
  for (const [width, height] of [
    [1440, 900],
    [390, 844],
    [1024, 768],
    [360, 800],
  ]) {
    console.log('start', width)
    await p.setViewportSize({ width, height })
    p.setDefaultTimeout(8000)
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('console', (m) => {
      if (['warning', 'error'].includes(m.type())) errors.push(m.text().slice(0, 220))
    })
    const click = (name) => p.getByRole('button', { name, exact: true }).first().click()
    const go = async (path) => {
      await p.goto(base + path)
      await p.locator('main > *').first().waitFor({ state: 'attached' })
    }
    const snap = async (name) => {
      console.log(name)
      await p.waitForTimeout(340)
      await p.evaluate(() =>
        Promise.all(
          [...document.images]
            .filter((i) => i.offsetWidth > 0 && i.getBoundingClientRect().top < innerHeight)
            .map((i) => i.decode().catch(() => null)),
        ),
      )
      const w = await p.evaluate(() => document.documentElement.scrollWidth)
      if (w > width) errors.push(name + ' overflow ' + w + ' / ' + width)
      await p.screenshot({ path: dir + '/' + name + '-' + width + '.png' })
    }
    await go('/discover')
    await p.evaluate(() => localStorage.removeItem('Vista:v1'))
    await go('/discover')
    await snap('discover')
    await go('/settings/demo')
    await click('雾岚湖 09:40')
    await accept(p)
    await p.waitForURL('**/places/lake')
    await snap('place')
    await go('/settings/demo')
    await click('列车 08:59')
    await accept(p)
    await p.waitForURL('**/trips/yunnan**')
    if (width <= 1100) await click('关闭')
    await snap('trip')
    await click('添加安排')
    await choose(p, '安排类型', '住宿')
    await p.getByLabel('酒店或民宿名称').fill('湖畔山居')
    await p.getByLabel('住宿地址').fill('示例路 12 号')
    await p.locator('dialog').evaluate((e) => (e.scrollTop = 0))
    await snap('hotel')
    await click('取消')
    await p.getByRole('link', { name: '调整这一天', exact: true }).click()
    await p.getByText('确认变更', { exact: true }).waitFor()
    await snap('change')
    console.log(width, 'done')
  }
} finally {
  console.log([...new Set(errors)])
  await browser.close()
}
assert.deepEqual(errors, [])
