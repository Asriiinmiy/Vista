import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const b = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
try {
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, locale: 'zh-CN' })
  p.on('requestfailed', (r) => {
    if (r.url().startsWith('https://')) console.log(new URL(r.url()).host, r.failure()?.errorText)
  })
  await p.goto('http://127.0.0.1:5173/places/sea')
  const button = (name) => p.getByRole('button', { name, exact: true })
  await button('出行参考').click({ timeout: 10000 })
  await button('查询天气').click()
  await button('加载地图').click()
  await p.waitForTimeout(8500)
  const dialog = await p.locator('dialog').innerText()
  const result = {
    weather: dialog.includes('°C'),
    map: (await p.locator('dialog svg image').count()) > 0 && !dialog.includes('地图未加载'),
  }
  console.log(result)
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 390)
  if (result.weather && result.map)
    await p.screenshot({ path: '../docs/ui/connected/locations-390.png' })
} finally {
  await b.close()
}
