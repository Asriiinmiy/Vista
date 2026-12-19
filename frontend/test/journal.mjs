import { choose, accept } from './controls.mjs'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const b = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
const p = await b.newPage({
  viewport: { width: 390, height: 844 },
  locale: 'zh-CN',
  hasTouch: true,
  timezoneId: 'Asia/Shanghai',
  reducedMotion: 'reduce',
})
p.setDefaultTimeout(14000)
await p.clock.setFixedTime(new Date('2026-12-13T09:40:00+08:00'))
const errors = []
p.on('dialog', (d) => d.accept())
p.on('pageerror', (e) => errors.push(e.message))
p.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text().slice(0, 240))
})
const go = async (path) => {
  await p.goto((process.env.BASE_URL || 'http://127.0.0.1:5173') + path)
  await p.locator('main>*').first().waitFor({ state: 'attached' })
}
const button = (name) => p.getByRole('button', { name, exact: true }).first()
const click = (name) => button(name).click()
const field = (name) => p.getByLabel(name, { exact: true }).first()
const see = (text) => p.getByText(text, { exact: false }).first().waitFor()
const db = () => p.evaluate(() => JSON.parse(localStorage.getItem('Vista:v1')))
const journal = () => p.evaluate(() => JSON.parse(localStorage.getItem('Vista:journal:v1:a')))
const current = async () => (await journal()).entries[0]
const body = () => p.locator('body').innerText()
const save = async () => {
  await click('保存到手帐')
  await p.locator('.quickJournal').waitFor({ state: 'detached' })
  await p.locator('.located').waitFor()
}
const upload = async (names) => {
  await field('选择照片').setInputFiles(names.map((n) => 'public/p/' + n + '.webp'))
  await p.waitForFunction(() => !document.querySelector('.editorTop')?.innerText.includes('写入'))
}
const edit = () => p.locator('.located [aria-label="编辑记录"]').click()
const role = async (name) => {
  await go('/settings/demo')
  await click(name)
  await see('当前角色')
}
const open = async () => {
  await button('发布').tap()
  await p.getByRole('button', { name: /记一笔.*仅自己可见/ }).tap()
  await field('手帐正文').waitFor()
}
const noLeak = async () => assert.doesNotMatch(await body(), /暗号|私照|手帐改名/)
try {
  await go('/discover')
  await p.evaluate(async () => {
    const x = JSON.parse(localStorage.getItem('Vista:v1'))
    x.users[0].favorites = ['n0']
    x.posts[0].images = ['blob:legacy']
    x.trips = x.trips.filter((t) => t.id !== 'baisha')
    x.mates.find((m) => m.id === 'm4').group.members.push({ user: 'b', edit: false })
    localStorage.setItem('trip-moment:v1', JSON.stringify(x))
    localStorage.removeItem('Vista:v1')
    const blob = await (await fetch('/p/lake.webp')).blob()
    await new Promise((ok, fail) => {
      const req = indexedDB.open('trip-moment:photos', 1)
      req.onupgradeneeded = () => req.result.createObjectStore('images')
      req.onsuccess = () => {
        const tx = req.result.transaction('images', 'readwrite')
        tx.objectStore('images').put(blob, 'blob:legacy')
        tx.oncomplete = () => {
          req.result.close()
          ok()
        }
        tx.onerror = fail
      }
    })
  })
  await go('/me')
  await p.locator('.post img').first().scrollIntoViewIfNeeded()
  await p.waitForFunction(
    () =>
      document.querySelector('.post img')?.src.startsWith('blob:') &&
      document.querySelector('.post img').naturalWidth > 1,
  )
  const old = await db()
  assert.deepEqual(old.users[0].favorites, ['n0'])
  assert.equal(old.trips[0].items[1].reminders[0].event, '出门')
  assert.match(await p.title(), /Vista 望野/)
  console.log('PASS legacy state, favorites, reminder, Blob')
  await go('/places/lake')
  await click('1 小时')
  await choose(p, '点位', '北岸观景台')
  await p.locator('.summary summary').click()
  await click('情况已变')
  await p.keyboard.press('Escape')
  assert.equal((await db()).observations[0].changed.length, 0)
  await p.getByText('查看替代行程').click()
  await p.locator('.change').waitFor()
  await p.locator('.change').getByText('取消').click()
  await p.locator('.moment').waitFor()
  assert.equal(await field('点位').innerText(), '北岸观景台')
  assert.equal(await p.locator('.observation').count(), 1)
  assert.equal(await p.locator('.summary').getAttribute('open'), '')
  await p
    .getByRole('button', { name: /记一笔/ })
    .first()
    .click()
  assert.equal(await field('记录地点').inputValue(), '雾岚湖')
  assert.equal(await button('保存到手帐').isDisabled(), true)
  await field('地点日期章').check()
  await field('手帐正文').fill('  ')
  assert.equal(await button('保存到手帐').isDisabled(), true)
  await field('手帐正文').fill('纯文字暗号')
  await field('发生日期').fill('2026-12-12')
  await save()
  assert.equal((await current()).tripId, null)
  await edit()
  await choose(p, '归入手帐', /云南六日/)
  await field('发生日期').fill('2026-12-15')
  await field('发生时间').fill('13:03')
  await save()
  assert.equal((await current()).day, '2026-12-15')
  await p.reload()
  await see('纯文字暗号')
  console.log('PASS place state, cancel, empty, text, move')
  await go('/journals/sunset')
  await click('记下第一笔')
  await upload(['blue'])
  await save()
  assert.equal(
    (await current()).blocks.find((b) => b.kind === 'photo').src.startsWith('private:a:'),
    true,
  )
  await p.reload()
  await p.waitForFunction(() => document.querySelector('.heroPrint img')?.naturalWidth > 1)
  await p.locator('.heroPrint').click()
  await p.locator('.zoomView img').waitFor()
  await p.keyboard.press('Escape')
  await edit()
  await choose(p, '归入手帐', '零散随记')
  await save()
  await p.reload()
  await p.waitForFunction(() =>
    [...document.querySelectorAll('.spread img')].some(
      (i) => i.src.startsWith('blob:') && i.naturalWidth > 1,
    ),
  )
  await open()
  await click('贴便签')
  await field('便签内容').fill('独立暗号')
  await save()
  await p.locator('.located .memo').click()
  await choose(p, '便签形状', '方形便利贴')
  await choose(p, '便签颜色', '雾蓝')
  await upload(['blue', 'sea', 'door'])
  await field('图注').fill('私照')
  await choose(p, '关联照片', /附在照片 1/)
  await p.locator('.editBlock.photo').nth(1).getByLabel('上移').press('Enter')
  await save()
  await p.reload()
  await see('独立暗号')
  let e = await current()
  const arr = e.blocks.filter((b) => b.kind === 'photo')
  assert.equal(arr[1].caption, '私照')
  assert.equal(e.blocks.find((b) => b.kind === 'memo').photoId, arr[1].id)
  await edit()
  await p.locator('.editBlock.photo').nth(1).getByLabel('移除照片').click()
  await field('手帐正文').fill('一段很长的记录'.repeat(120))
  await save()
  await click('展开全部')
  assert.equal((await current()).blocks.find((b) => b.kind === 'memo').photoId, '')
  assert.equal(await p.locator('.located .memo.square.blue').count(), 1)
  await p.locator('.located [aria-label="删除记录"]').click()
  await accept(p)
  await p.getByText('撤销删除').click()
  await see('独立暗号')
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 390)
  console.log('PASS photos, enlarged, mixed, memo, ordering, orphan, undo')
  await open()
  await field('手帐正文').fill('草稿暗号')
  await upload(['lane'])
  await p.keyboard.press('Escape')
  await p.reload()
  await open()
  assert.equal(await field('手帐正文').inputValue(), '草稿暗号')
  await p.evaluate(() => {
    const set = Storage.prototype.setItem
    window.fail = true
    Storage.prototype.setItem = function (k, v) {
      if (k.includes('journal') && window.fail) throw new DOMException('full', 'QuotaExceededError')
      return set.call(this, k, v)
    }
  })
  await field('手帐正文').fill('容量暗号')
  await click('保存到手帐')
  await see('存储失败')
  assert.equal(await field('手帐正文').inputValue(), '容量暗号')
  assert.doesNotMatch(JSON.stringify((await journal()).entries), /容量暗号/)
  await p.evaluate(() => {
    window.fail = false
  })
  await save()
  await go('/journals/yunnan')
  await click('改封面')
  await field('手帐标题').fill('手帐改名')
  await field('封面照片').setInputFiles('public/p/north.webp')
  await click('保存封面')
  await see('手帐改名')
  assert.equal((await db()).trips[0].name, old.trips[0].name)
  console.log('PASS drafts, quota failure and recovery, independent cover')
  await go('/trips/yunnan')
  await p.locator('.days button').nth(1).click()
  await p.locator('.tripTabs a').last().click()
  await p.locator('.spread').waitFor()
  assert.match(p.url(), /day=2026-12-16/)
  await p.locator('.tripTabs a').first().click()
  await p.locator('.days button').nth(1).waitFor()
  assert.equal(
    await p
      .locator('.days .on')
      .innerText()
      .then((t) => t.includes('Day 2')),
    true,
  )
  await p.locator('.nodeTitle').first().click()
  await p.getByRole('button', { name: /记一笔.*仅自己可见/ }).click()
  assert.equal(await field('记录地点').inputValue(), '丽江古城')
  await field('手帐正文').fill('节点暗号')
  await save()
  const direct = new URL(p.url()).pathname + new URL(p.url()).search
  await go('/trips/yunnan?day=2026-12-16')
  await p.locator('.memoryMark').click()
  await see('节点暗号')
  await open()
  await field('手帐正文').fill('未发暗号')
  await p.keyboard.press('Escape')
  await role('B · 游客小黎')
  await noLeak()
  await go(direct)
  await noLeak()
  assert.equal(await p.locator('.spread img').count(), 0)
  await go('/trips/yunnan?day=2026-12-16')
  await noLeak()
  assert.equal(await p.locator('.memoryMark').count(), 0)
  await open()
  assert.equal(await field('手帐正文').inputValue(), '')
  await p.keyboard.press('Escape')
  await click('搜索')
  await p.locator('dialog input').fill('暗号')
  await see('没有匹配结果')
  await p.keyboard.press('Escape')
  await go('/journals/baisha')
  await see('无权查看')
  await role('A · 林野')
  await go('/trips/yunnan?day=2026-12-16')
  await click('复制公开行程')
  await see('公开副本')
  assert.equal(await p.locator('.memoryMark').count(), 0)
  assert.doesNotMatch(JSON.stringify(await db()), /暗号|私照|手帐改名/)
  await go('/trips/yunnan?day=2026-12-16')
  await p.locator('.nodeTitle').first().click()
  await click('编辑安排')
  await click('删除安排')
  await accept(p)
  await go(direct)
  await see('节点暗号')
  await see('丽江古城')
  await click('按日期或地点查找')
  await p.locator('dialog input').fill('丽江古城')
  await p.locator('dialog .line').click()
  await see('节点暗号')
  console.log(
    'PASS trip dates, linked entries, group isolation, public copy, deleted place, private search',
  )
  await go('/settings/demo')
  await click('列车 08:59')
  await accept(p)
  await click('关闭')
  await p.getByRole('link', { name: '调整这一天' }).click()
  await p.locator('.change').waitFor()
  assert.match(await p.locator('.change').innerText(), /16:00/)
  await click('取消')
  await p.waitForURL('**/trips/yunnan**')
  assert.equal(new URL(p.url()).searchParams.has('item'), false)
  assert.equal(await p.locator('dialog[open]').count(), 0)
  await go('/assistant?place=lake')
  await see('已于 08:15 结束')
  await p.getByRole('button', { name: /改为调整.*16:00.*丽江古城/ }).click()
  await p.locator('.change').waitFor()
  assert.match(await p.locator('.change').innerText(), /丽江古城/)
  await go('/assistant?place=sea')
  await see('当天已安排海湾美术馆')
  assert.equal(await p.locator('.change').count(), 0)
  await go('/journals/loose')
  await see('容量暗号')
  await open()
  await click('放弃草稿')
  await accept(p)
  await p.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('Vista:v1'))
    db.trips[1].days[0].date = db.trips[0].days[0].date
    localStorage.setItem('Vista:v1', JSON.stringify(db))
  })
  await go('/discover')
  await open()
  assert.equal((await field('归入手帐').textContent()).trim(), '零散随记')
  await field('手帐正文').fill('九张照片')
  await upload(Array(10).fill('blue'))
  await see('最多 9 张')
  assert.ok(await button('保存到手帐').isDisabled())
  await p.evaluate(() => {
    const original = IDBFactory.prototype.open
    IDBFactory.prototype.open = function (...args) {
      if (args[0].endsWith(':journal')) throw Error('quota')
      return original.apply(this, args)
    }
    window.restoreDatabase = () => {
      IDBFactory.prototype.open = original
    }
  })
  await upload(['blue'])
  await see('照片尚未写入')
  assert.equal(await field('手帐正文').inputValue(), '九张照片')
  assert.ok(await button('保存到手帐').isDisabled())
  await p.evaluate(() => window.restoreDatabase())
  await upload(['blue', 'lake', 'sea', 'city', 'town', 'woods', 'door', 'pup', 'roof'])
  await save()
  assert.equal((await current()).blocks.filter((b) => b.kind === 'photo').length, 9)
  await p.reload()
  await click('展开全部')
  assert.equal(await p.locator('.located .print').count(), 9)
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 390)
  await p.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('Vista:v1'))
    db.trips[1].days[0].date = '2026-12-12'
    db.trips[1].items.forEach((i) => {
      i.zone = i.toZone = 'America/Los_Angeles'
      i.date = '2026-12-12'
    })
    localStorage.setItem('Vista:v1', JSON.stringify(db))
  })
  await go('/journals/sunset')
  await click('记一笔')
  assert.equal(await field('当地时区').innerText(), 'America/Los_Angeles')
  assert.equal(await field('发生日期').inputValue(), '2026-12-12')
  await field('手帐正文').fill('当地日期')
  await save()
  assert.equal((await current()).zone, 'America/Los_Angeles')
  assert.equal((await current()).day, '2026-12-12')
  console.log('PASS concurrent trips, nine photos, image write failure, local timezone')
  assert.deepEqual(errors, [])
  console.log('PASS expired events and journal survival after public demo reset')
} catch (err) {
  console.error(
    err.message.slice(0, 650),
    err.stack.split('\n').filter((l) => l.includes('journal.mjs')),
    (await body()).slice(-550),
    errors,
  )
  process.exitCode = 1
} finally {
  await b.close()
}
