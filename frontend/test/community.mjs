import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { choose, accept } from './controls.mjs'
const b = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
const errors = []
const p = await b.newPage({ viewport: { width: 390, height: 844 } })
p.on('pageerror', (e) => errors.push(e.message))
p.on('console', (m) => {
  if (['error', 'warning'].includes(m.type())) errors.push(m.text().slice(0, 200))
})
p.setDefaultTimeout(10000)
await p.clock.setFixedTime(new Date('2026-12-14T09:40:00+08:00'))
const go = async (path) => {
  await p.goto((process.env.BASE_URL || 'http://127.0.0.1:5173') + path)
  await p.locator('main>*').first().waitFor({ state: 'attached' })
}
const btn = (name) => p.getByRole('button', { name, exact: true })
const click = (name) => btn(name).click()
const field = (name) => p.getByLabel(name, { exact: true })
const snap = async (name) => {
  await p.waitForTimeout(450)
  await p.screenshot({ path: '../docs/ui/community/' + name + '.png' })
}
const db = () => p.evaluate(() => JSON.parse(localStorage.getItem('Vista:v1')))
async function share(book) {
  await p.locator('.shareStory .pickPart').first().waitFor()
  await snap(book ? 'pick-journal' : 'pick-route')
  if (book) {
    await p.locator('.pickPart').filter({ hasText: '起早了' }).click()
    await p.locator('.pickPart').filter({ hasText: '照片' }).first().click()
  } else {
    await p.locator('.pickPart').first().click()
    await p.locator('.pickPart').nth(1).click()
  }
  await p.getByRole('button', { name: /下一步 · 已选/ }).click()
  await field('分享标题').fill(book ? '早上的阳光' : '我的公开路线')
  if (book) await choose(p, '公开地点', '丽江古城')
  await field('话题标签').fill('#小众旅行 #浪漫 #小众旅行')
  await click('预览分享')
  await p.locator('.previewPhotos').waitFor()
  await snap(book ? 'preview-journal' : 'preview-route')
  assert.doesNotMatch(await p.locator('.shareStory').innerText(), /民宿门口|07:18|橘子|VS103|客栈|车票/)
  await click(book ? '发布手帐' : '发布行程')
  assert.ok(!(await db()).posts.some((n) => n.title === '早上的阳光'))
  await accept(p)
  await p.locator('.storyPage').waitFor()
  const post = (await db()).posts[0]
  assert.deepEqual(post.tags, ['小众旅行', '浪漫'])
  assert.doesNotMatch(
    JSON.stringify(post),
    /民宿门口|07:18|橘子|VS103|客栈|车票|private:|yunnan|baisha|2026-/,
  )
  if (book) assert.deepEqual(post.excerpts, ['起早了半小时，刚好看见第一束光落在山尖。'])
  else assert.deepEqual(post.stages, [['lake', 'town'], ['town']])
  return post
}
try {
  await go('/discover')
  await p.locator('.post').first().waitFor()
  await p.locator('.mailbox').hover()
  for (const width of [320, 360, 390, 414, 480, 681, 768, 860, 861, 1024, 1440]) {
    await p.setViewportSize({ width, height: 844 })
    await p.evaluate(() => window.scrollTo(1000, 0))
    assert.equal(await p.evaluate(() => scrollX), 0, 'page drift ' + width)
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), width)
  }
  await p.locator('.save').first().hover()
  assert.equal(
    await p
      .locator('.save')
      .first()
      .evaluate((e) => getComputedStyle(e).backgroundColor),
    'rgba(0, 0, 0, 0)',
  )
  await snap('hover')
  await p.setViewportSize({ width: 390, height: 844 })
  await p.evaluate(() => document.querySelector('#inspiration').scrollIntoView())
  await snap('mixed')
  await click('只看行程')
  assert.equal(await p.locator('.post').count(), 2)
  await snap('routes')
  await p.locator('.post .cover').first().click()
  await p.locator('.publicRoute').waitFor()
  await snap('route')
  await p.getByText('用这条路线规划行程').click()
  await p.locator('.result .paper').waitFor()
  assert.equal(await p.locator('.result .paper>div.stack').count(), 2)
  await go('/discover')
  await click('只看手帐')
  await p.locator('.post .cover').first().click()
  await p.locator('.publicPaper').waitFor()
  await snap('journal-public')
  await p.getByText('#古城漫步', { exact: true }).click()
  await p.locator('dialog[aria-label=搜索]').waitFor()
  assert.equal(await p.locator('dialog [type=search]').inputValue(), '#古城漫步')
  assert.equal(await p.locator('dialog a[href^="/notes/"]').count(), 2)
  await snap('tag')
  await click('关闭')
  console.log('PASS navigation, tags, mixed feed, hover, widths')
  await go('/trips/yunnan')
  await click('分享行程')
  const route = await share(false)
  // Test an independent public image, including after losing access to the original.
  const original = await p.evaluate(async () => {
    const key = 'Vista:journal:v1:a',
      library = JSON.parse(localStorage.getItem(key))
    const block = library.entries[0].blocks[0]
    block.src = 'private:a:sample'
    const blob = await (await fetch('/p/roof.webp')).blob()
    await new Promise((resolve, reject) => {
      const request = indexedDB.open('Vista:photos:journal', 1)
      request.onupgradeneeded = () => request.result.createObjectStore('images')
      request.onsuccess = () => {
        const tx = request.result.transaction('images', 'readwrite')
        tx.objectStore('images').put(blob, block.src)
        tx.oncomplete = () => {
          request.result.close()
          resolve()
        }
        tx.onerror = reject
      }
      request.onerror = reject
    })
    localStorage.setItem(key, JSON.stringify(library))
    return localStorage.getItem(key)
  })
  await go('/journals/baisha')
  await click('分享手帐')
  const entry = await share(true)
  assert.match(entry.images[0], /^blob:/)
  assert.equal(await p.evaluate(() => localStorage.getItem('Vista:journal:v1:a')), original)
  await go('/discover')
  await click('搜索')
  await p.locator('[type=search]').fill('#小众旅行')
  assert.equal(await p.locator('dialog a[href^="/notes/"]').count(), 2)
  await click('关闭')
  await click('发布')
  await click('写笔记')
  await field('话题标签').fill('#北岸 #避雷')
  await field('标题').fill('不要错过北岸的早晨')
  await p.locator('dialog textarea').fill('沿着北岸走。')
  await p.locator('dialog input[type=file]').setInputFiles('public/p/blue.webp')
  await p.locator('dialog .thumb').waitFor()
  await click('发布笔记')
  await p.locator('.storyPage').waitFor()
  assert.deepEqual((await db()).posts[0].tags, ['北岸', '避雷'])
  await p.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('Vista:v1'))
    d.user = 'b'
    localStorage.setItem('Vista:v1', JSON.stringify(d))
  })
  await go('/notes/' + entry.id)
  await p.locator('.publicPaper').waitFor()
  await p.waitForFunction(
    () =>
      document.querySelector('.current img')?.naturalWidth > 1 &&
      document.querySelector('.current img').src.startsWith('blob:'),
  )
  assert.equal(await btn('撤回分享').count(), 0)
  await click('收藏')
  await go('/me')
  await p.locator('a[href="/notes/' + entry.id + '"]').waitFor()
  await go('/notes/' + route.id)
  assert.equal(await p.locator('.publicRoute>div').count(), 2)
  await p.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('Vista:v1'))
    d.user = 'a'
    localStorage.setItem('Vista:v1', JSON.stringify(d))
  })
  await go('/notes/' + entry.id)
  await click('撤回分享')
  await accept(p)
  await p.waitForURL((u) => u.pathname === '/me')
  assert.equal(
    (await db()).posts.some((n) => n.id === entry.id),
    false,
  )
  assert.deepEqual(errors, [])
  console.log('PASS share, preview, redaction, tags, search, account, favorites, withdraw')
} catch (e) {
  console.log(p.url(), errors, (await p.locator('body').innerText()).slice(-430))
  await snap('failure')
  throw e
} finally {
  await b.close()
}
