import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
const output = '../docs/ui/review5-controls/' + (process.argv[2] || 'after')
mkdirSync(output, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
const errors = []
try {
  for (const width of process.argv.slice(3).map(Number).length
    ? process.argv.slice(3).map(Number)
    : [390, 1440]) {
    const p = await browser.newPage({
      locale: 'zh-CN',
      viewport: {
        width,
        height: width <= 390 ? 844 : width === 768 ? 1024 : width === 1024 ? 768 : 900,
      },
      hasTouch: width === 320 || width === 768,
    })
    p.setDefaultTimeout(18000)
    p.on('pageerror', (e) => errors.push(e.message))
    await p.goto('http://127.0.0.1:5173/trips')
    await p.locator('.sampleWalk summary').click()
    await p.getByRole('button', { name: '创建西湖示例行程' }).click()
    const map = p.locator('.routeCanvas .atlas')
    await map.waitFor()
    const controls = map.locator('.bar')
    const plus = controls.getByRole('button', { name: '放大', exact: true })
    const minus = controls.getByRole('button', { name: '缩小', exact: true })
    const fit = controls.getByRole('button', { name: '查看全图', exact: true })

    const live = process.env.VISTA_LIVE === '1'
    if (live) {
      await controls.getByRole('button', { name: '加载地图' }).click()
      await map.locator('.canvas image').first().waitFor()
      await tilesReady(p)
      assert(await map.locator('.canvas a[href*="copyright"]').isVisible())
      assert(
        await map
          .locator('.canvas image')
          .evaluateAll(
            (nodes) =>
              nodes.length > 0 &&
              nodes.every(
                (n) =>
                  ['x', 'y', 'width', 'height'].every((attr) =>
                    Number.isInteger(+n.getAttribute(attr)),
                  ) && +n.getAttribute('width') === 256,
              ),
          ),
      )
    }

    await minus.hover()
    await p.waitForTimeout(500)
    const snap = async (name) => {
      await p.screenshot({ path: output + '/' + name + '-' + width + '.png' })
    }
    await snap('hover')
    const geometry = await minus.evaluate((el) => {
      const box = getComputedStyle(el.closest('.bar'), '::before'),
        face = getComputedStyle(el, '::before')
      return {
        button: el.offsetHeight,
        bg: getComputedStyle(el).backgroundColor,
        inner: face.height,
        outer: box.height,
        outline: face.outline,
      }
    })
    console.log(width, geometry)
    await plus.focus()
    await p.keyboard.press('Tab')
    await p.waitForTimeout(280)
    await snap('keyboard')
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), width)
    if (!live) {
      const note = await map.locator('.mapNote').boundingBox()
      assert(note.y + note.height <= (await controls.boundingBox()).y)
    }

    assert.equal(geometry.button, 44)
    assert.equal(geometry.bg, 'rgba(0, 0, 0, 0)')
    assert.equal(geometry.inner, '30px')
    assert.equal(geometry.outer, '36px')
    assert.match(await minus.evaluate((n) => getComputedStyle(n, '::before').outline), /2px solid/)
    const svg = map.locator('.canvas svg')
    const zoom = async () => Number(await map.getAttribute('data-zoom'))
    const base = await zoom()
    const pin = svg.locator('g[aria-label^="定位第"]').first()
    const point = () =>
      pin.evaluate((g) => {
        const matrix = g.transform.baseVal[0].matrix
        return { x: matrix.e, y: matrix.f }
      })
    const before = await point()
    if (live) {
      await plus.click()
      assert.equal(await zoom(), base + 1)
      await tilesReady(p)
      assert(await map.locator('.canvas a[href*="copyright"]').isVisible())
      await snap('detail')
      await p.close()
      continue
    }
    await minus.click()
    assert.equal(await zoom(), base - 1)
    await fit.click()
    assert.equal(await zoom(), base)
    assert.deepEqual(await point(), before)
    for (let i = base; i < 19; i++) await plus.click()
    assert.equal(await zoom(), 19)
    assert(await plus.isDisabled())
    await fit.click()
    const rect = await svg.boundingBox()
    const x = Math.floor(rect.x + rect.width * 0.45),
      y = Math.floor(rect.y + rect.height * 0.45)
    await p.mouse.move(x, y)
    await p.mouse.wheel(0, -105)
    await p.waitForTimeout(280)
    assert.equal(await zoom(), base + 1)
    const after = await point()
    assert(Math.abs(after.x - (before.x * 2 - x + rect.x)) < 2)
    assert(Math.abs(after.y - (before.y * 2 - y + rect.y)) < 2)
    await fit.click()
    if (width === 1440) {
      await p.mouse.move(x, y)
      for (let i = 0; i < 6; i++) await p.mouse.wheel(0, -10)
      await p.waitForTimeout(240)
      assert.equal(await zoom(), base + 1)
      await fit.click()
    }
    await p.mouse.move(x, y)
    await p.mouse.down()
    await p.mouse.move(x + 30, y - 20, { steps: 6 })
    await p.mouse.up()
    const dragged = await point()
    assert(Math.abs(dragged.x - before.x - 30) < 1.5)
    await plus.click()
    assert(Math.abs((await point()).x - (dragged.x * 2 - rect.width / 2)) < 2)
    await fit.click()
    await p.mouse.dblclick(x, y)
    assert.equal(await zoom(), base + 1)
    await fit.click()
    if (width === 320 || width === 768) {
      const dev = await p.context().newCDPSession(p)
      const pinch = (type, d) =>
        dev.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: d
            ? [
                { id: 11, x: x - d, y },
                { id: 12, x: x + d, y },
              ]
            : [],
        })
      await pinch('touchStart', 24)
      for (let d = 26; d <= 48; d += 4) await pinch('touchMove', d)
      await pinch('touchEnd')
      await p.waitForTimeout(250)
      assert.equal(await zoom(), base + 1)
      await fit.click()
      await dev.detach()
    }
    if (width === 390) {
      await p.route('https://tile.openstreetmap.org/**', (r) => r.abort())
      await controls.getByRole('button', { name: '加载地图' }).click()
      await map.getByRole('button', { name: /底图未加载/ }).waitFor()
      await minus.click()
      assert.equal(await zoom(), base - 1)
      await fit.click()
      await snap('offline')
    }
    console.log('PASS', width, 'hover, focus, fit, zoom, drag, pointer anchor')
    await p.close()
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}

async function tilesReady(p) {
  await p.waitForFunction(
    () => {
      const tiles = document.querySelectorAll('.routeCanvas .canvas image')
      return tiles.length > 0 && Array.from(tiles).every((t) => t.classList.contains('arrived'))
    },
    null,
    { timeout: 30000 },
  )
  await p.waitForTimeout(250)
}
