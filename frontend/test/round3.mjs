import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const dir = '../docs/ui/' + (process.argv[2] || 'audit1')
mkdirSync(dir, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
const errors = []
const routes = {
  discover: '/discover',
  places: '/places',
  place: '/places/lake',
  note: '/notes/n4',
  mates: '/mates',
  mate: '/mates/m0',
  group: '/groups/m0',
  trips: '/trips',
  trip: '/trips/yunnan',
  assistant: '/assistant',
  me: '/me',
  inbox: '/inbox',
  settings: '/settings',
  journal: '/journals/baisha',
  journals: '/journals',
  chat: '/assistant/chat',
  explore: '/explore',
  profile: '/settings/profile',
  account: '/settings/account',
  interests: '/settings/interests',
  notifications: '/settings/notifications',
  display: '/settings/display',
  demo: '/settings/demo',
  change: '/assistant?place=lake',
  privacy: '/settings/privacy',
  footprints: '/footprints',
  conversations: '/conversations',
  ops: '/ops',
  space: '/groups/m0/space',
}
const widths = process.argv.slice(3).map(Number)
try {
  for (const w of widths.length ? widths : [1920, 390, 1366, 2560, 1440, 768, 1024, 320]) {
    const p = await browser.newPage({
      viewport: {
        width: w,
        height:
          w === 360
            ? 800
            : w === 768
              ? 1024
              : w === 1024
                ? 768
                : w === 390
                  ? 844
                  : w === 320
                    ? 720
                    : w === 1366
                      ? 768
                      : w === 1440
                        ? 900
                        : w === 2560
                          ? 1440
                          : 1080,
      },
      locale: 'zh-CN',
      hasTouch: w < 800,
    })
    await p.clock.setFixedTime(new Date('2026-12-16T09:40:00+08:00'))
    p.setDefaultTimeout(12000)
    p.on('pageerror', (e) => errors.push([w, p.url(), e.message]))
    for (const [k, url] of Object.entries(routes)) {
      console.log(w, k)
      await p.goto('http://127.0.0.1:5173' + url)
      await p.locator('main>*').first().waitFor({ state: 'attached' })
      await p.waitForTimeout(130)
      const report = await p.evaluate(async () => {
        await document.fonts.ready
        await Promise.all(
          [...document.images]
            .filter((i) => i.getBoundingClientRect().top < innerHeight && i.clientWidth)
            .map((i) =>
              Promise.race([i.decode().catch(() => null), new Promise((r) => setTimeout(r, 900))]),
            ),
        )
        return {
          width: document.documentElement.scrollWidth,
          extra: document.querySelector('.planner')
            ? document.documentElement.scrollHeight - innerHeight
            : 0,
          broken: [...document.images]
            .filter((i) => i.clientWidth && i.complete && !i.naturalWidth)
            .map((i) => i.currentSrc),
          text: document.querySelector('main').innerText.length,
        }
      })
      if (report.width > w || report.extra > 1 || report.broken.length || !report.text)
        errors.push([w, k, report])
      if (
        [390, 1440, 360, 768, 1024, 1920].includes(w) ||
        ['discover', 'places', 'trip', 'me', 'mates'].includes(k)
      )
        await p.screenshot({ path: dir + '/' + k + '-' + w + '.png' })
    }
    console.log(w, Object.keys(routes).length, 'routes', JSON.stringify(errors.slice(-4)))
    await p.close()
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
