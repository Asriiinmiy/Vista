import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
const b = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
const errors = []
try {
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, locale: 'zh-CN', hasTouch: true })
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(7000)
  const go = (path) => p.goto('http://127.0.0.1:5173' + path)
  const click = (name) => p.getByRole('button', { name, exact: true }).first().click()
  const shot = async (name) => {
    await p.waitForTimeout(400)
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), p.viewportSize().width)
    await p.screenshot({
      path: '../docs/ui/review3-check/' + name + '-' + p.viewportSize().width + '.png',
    })
  }
  await p.clock.setFixedTime(new Date('2026-12-16T09:40:00+08:00'))
  await go('/trips')
  await click('新建行程')
  for (let i = 0; i < 8; i++) await click('下月')
  await click('2027-08-18')
  await click('2027-08-20')
  await p
    .getByText(/3 天 2 夜/)
    .first()
    .waitFor()
  await shot('august')
  await click('开始规划')
  await p.locator('.planner').waitFor()
  await p.locator('.picker .icon[aria-label^=选择]').first().click()
  await p.locator('.nodeTitle').first().waitFor()
  await click('添加安排')
  await p.locator('dialog .picker .icon[aria-label^=选择]').nth(1).click()
  await p.locator('.nodeTitle').nth(1).waitFor()
  await p.locator('.period').click()
  await p
    .getByLabel('行程名称', { exact: true })
    .fill('和朋友一起去看山看海的八月夏日漫游计划 · 从清晨的第一班车到最后一场日落')
  await click('保存日期')
  await p.locator('dialog').waitFor({ state: 'hidden' })
  await p.addStyleTag({ content: 'html {font-size: 20px !important} body {font-size: 20px !important}' })
  await p.waitForTimeout(2300)
  assert.deepEqual(
    await p.evaluate(() => [
      window.scrollY,
      document.documentElement.scrollHeight,
      document.querySelector('.planner').getBoundingClientRect().top,
    ]),
    [0, 844, 0],
  )
  await shot('long')
  console.log('PASS Aug 18–20 + two recommendations + enlarged base text')
  await go('/places/hz-bridge')
  await click('记一笔')
  const input = p.getByLabel('手帐正文')
  await input.fill('测试写入失败后，文字还在')
  await p.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (...args) {
      if (args[0] instanceof Blob) {
        IDBObjectStore.prototype.put = put
        throw new DOMException('Simulated quota error', 'QuotaExceededError')
      }
      return put.apply(this, args)
    }
  })
  const file = p.getByLabel('选择照片', { exact: true })
  await file.setInputFiles('public/p/lake.webp')
  await p.getByText(/照片尚未写入本机/).waitFor()
  assert.equal(await input.inputValue(), '测试写入失败后，文字还在')
  await shot('write-failed')
  await file.setInputFiles('public/p/lake.webp')
  await p.locator('dialog.quickJournal img').first().waitFor()
  await click('保存到手帐')
  await p.waitForURL('**/journals/**')
  console.log('PASS simulated photo write failure retained text and retry saved')
  await p.setViewportSize({ width: 1440, height: 900 })
  await p.goto(pathToFileURL(resolve('../docs/vista-review-report.html')).href)
  await p.locator('#screen option').first().waitFor({ state: 'attached' })
  const checked = await p.evaluate(async () => {
    const files = []
    for (const opt of document.querySelector('select').options) {
      document.querySelector('select').value = opt.value
      document.querySelector('select').onchange()
      for (const button of document.querySelectorAll('#sizes button')) {
        button.click()
        for (const img of document.querySelectorAll('#pair img')) files.push(img.src)
      }
    }
    for (const a of document.querySelectorAll('#more button')) {
      a.click()
      files.push(document.querySelector('#stage').src)
    }
    return files
  })
  const { fileURLToPath } = await import('node:url')
  const { statSync } = await import('node:fs')
  for (const path of checked) assert(statSync(fileURLToPath(path)).size > 0, path)
  console.log('PASS viewer files', checked.length)
  assert.deepEqual(errors, [])
} finally {
  await b.close()
}
