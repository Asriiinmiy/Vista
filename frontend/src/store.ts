import { account, request, workspace, saveDocument, whenLeaving, openLive } from './api'
import { ask } from './confirm'
import { defineStore } from 'pinia'
import { ref, computed, watch, reactive } from 'vue'
import { read, save, resetPhotos, temporary } from './repository'
import { date, instant, uid, minute } from './clock'
import { makeTrip, events, due, departure, ride } from './travel'
import { seed } from './seed'
import { recent, toggle } from './community'
import type { Trip } from './model'
export const useStore = defineStore('travel', () => {
  const db = ref(read()),
    now = ref(db.value.fixed ?? Date.now()),
    today = computed(() => date(now.value))
  watch(
    db,
    (state) => {
      if (state.users.some((u) => u.id === 'a') && !state.trips.some((t) => t.id === 'baisha')) {
        const year = Number(date(now.value).slice(0, 4)) - (date(now.value).slice(5) < '01-13' ? 1 : 0)
        state.trips.push({
          ...makeTrip('a', '白沙 · 大风的一天', year + '-01-12', 2, 'roof'),
          id: 'baisha',
        })
      }
    },
    { immediate: true, flush: 'sync' },
  )
  const user = (id: string) => db.value.users.find((u) => u.id === id)!
  const me = computed(() => user(db.value.user))
  const place = (id: string) => db.value.places.find((p) => p.id === id)!
  const spot = (p: string, id: string) => place(p)?.spots.find((s) => s.id === id)?.name || '景区内'
  const feed = (id: string, hours = 3, point = '') =>
    recent(db.value.observations, id, now.value, hours, point)
  const own = computed(() => db.value.trips.filter((t) => t.owner === me.value.id))
  const access = (t: Trip) =>
    !!t.role ||
    t.owner === me.value.id ||
    db.value.mates.some((m) => m.trip === t.id && m.group.members.some((p) => p.user === me.value.id))
  const trips = computed(() => db.value.trips.filter(access))
  const likes = (id: string) => db.value.users.filter((u) => u.likes.includes(id)).length
  const messages = computed(() => db.value.messages.filter((m) => m.user === me.value.id))
  const toast = ref(''),
    jump = ref(''),
    panel = ref(''),
    context = ref(''),
    point = ref(''),
    failNext = ref(false)
  const feeds = reactive<
    Record<string, { hours: number; spot: string; expanded: boolean; highlight: string }>
  >({})
  const responding = ref('')
  const filters = reactive({
    feature: 0,
    sort: '推荐',
    localCity: '',
    following: false,
    kind: '全部',
    city: '全部',
    tag: '全部',
    interest: '全部',
    where: '',
    when: '',
    q: '',
    collapsed: false,
  })
  let timer: number
  function say(text: string, url = '') {
    toast.value = text
    jump.value = url
    clearTimeout(timer)
    timer = window.setTimeout(() => (toast.value = ''), 4200)
  }
  function open(name: string, id = '', spot = '') {
    responding.value = ''
    context.value = id
    point.value = spot
    panel.value = name
  }
  function notify(user: string, text: string, url: string) {
    db.value.messages.unshift({ id: uid(), user, text, url, at: now.value, read: false })
  }
  const nextRide = computed(
    () =>
      own.value
        .flatMap((t) =>
          t.items
            .filter((i) => ride(i) && i.status !== '已取消' && i.start! > now.value)
            .map((i) => ({
              t,
              i,
              time: departure(
                i,
                i.reminders.find((r) => r.user === me.value.id),
              ),
            })),
        )
        .sort((a, b) => a.i.start! - b.i.start!)[0],
  )
  function check() {
    now.value = db.value.fixed ?? Date.now()
    if (account) return
    const list = due(trips.value, me.value.id, now.value, db.value.messages)
    if (list.length) db.value.messages.unshift(...list.reverse())
    const valid = list.filter((n) => n.ends >= now.value)
    if (valid.length && !me.value.quietReminders)
      say(
        valid.length === 1 ? valid[0].text : valid.length + ' 条行程提醒',
        valid.length === 1 ? valid[0].url : '/inbox',
      )
  }
  function advance(mins: number) {
    if (mins === 0) {
      const e = events(trips.value, me.value.id).find((e) => e.at > now.value)
      if (!e) return say('没有待触发的提醒')
      db.value.fixed = e.at
    } else db.value.fixed = now.value + mins * minute
    check()
  }
  function switchAccount(id: string) {
    if (account) return
    if (!db.value.users.some((u) => u.id === id)) return
    panel.value = ''
    db.value.user = id
    me.value.lastAccess = Date.now()
    filters.q = ''
    filters.following = false
    filters.kind = '全部'
    check()
    say('当前角色 · ' + me.value.name)
  }
  async function reset(time = '') {
    if (account) return false
    if (
      !(await ask(
        '将重置本机行程、公开笔记、发布草稿和演示账号偏好。私人手帐和新增的本机账号会保留。',
        '确认重置',
      ))
    )
      return false
    temporary.value = false
    resetPhotos()
    const initial = seed(time ? instant(date(Date.now()), time) : null, time === '08:59')
    const localAccounts = db.value.users.filter(
      (u) => !initial.users.some((seedUser) => seedUser.id === u.id),
    )
    initial.users.push(...localAccounts.map((u) => ({ ...u, favorites: [], likes: [] })))
    db.value = initial
    check()
    panel.value = ''
    Object.keys(feeds).forEach((k) => delete feeds[k])
    filters.feature = 0
    filters.collapsed = false
    return true
  }

  const online = !!account
  const live = ref(false),
    revision = ref(0)
  let sequence = 0
  const syncing = ref(false),
    connection = ref('')
  const writeError = ref('')
  function settings() {
    const {
      blocked,
      hideBadge,
      hideJournal,
      quietReminders,
      lightGlass,
      darkGlass,
      noPersonal,
      skipped,
    } = me.value
    return {
      blocked,
      hideBadge,
      hideJournal,
      quietReminders,
      lightGlass,
      darkGlass,
      noPersonal,
      skipped,
    }
  }
  async function refresh() {
    if (!account) return
    const ticket = ++sequence
    try {
      const data = await workspace()
      if (ticket !== sequence) return
      const alerts = data.messages.filter(
        (m) =>
          m.url.startsWith('/trips/') &&
          !m.read &&
          !messages.value.some((old) => old.id === m.id) &&
          (m.ends || 0) >= Date.now(),
      )
      Object.assign(
        data.users.find((u) => u.id === account!.id)!,
        account,
        settings(),
      )
      for (const k of [
        'users',
        'posts',
        'mates',
        'observations',
        'trips',
        'messages',
        'discussions',
      ] as const) {
        if (JSON.stringify(db.value[k]) !== JSON.stringify(data[k]))
          Object.assign(db.value, { [k]: data[k] })
      }
      connection.value = ''
      if (alerts.length && !me.value.quietReminders)
        say(
          alerts.length === 1 ? alerts[0].text : alerts.length + ' 条行程提醒',
          alerts.length === 1 ? alerts[0].url : '/inbox',
        )
    } catch (e) {
      connection.value = (e as Error).message
    }
  }
  async function write(path: string, body?: unknown, method = 'POST') {
    if (!online) return true
    if (syncing.value) {
      say('正在同步，请稍后再试')
      return false
    }
    writeError.value = ''
    syncing.value = true
    sequence++
    try {
      await request('/me' + path, method, body)
      await refresh()
      return true
    } catch (e) {
      writeError.value = (e as Error).message
      say(writeError.value)
      await refresh()
      return false
    } finally {
      syncing.value = false
    }
  }
  async function markTrip(id: string, item: string, active: boolean) {
    const t = trips.value.find((t) => t.id === id)
    if (!t) return false
    if (online) return write('/trips/' + id + '/mark', { item, active, version: t.version }, 'PUT')
    if (!item) t.archived = active
    else {
      t.checkins ??= {}
      if (active) t.checkins[item] = now.value
      else delete t.checkins[item]
    }
    return true
  }
  async function commitTrip(t: Trip, version = 0, reminderItem = '') {
    if (online) {
      const path = '/trips/' + t.id
      if (reminderItem)
        return write(
          path + '/reminders/' + reminderItem + '?version=' + version,
          { reminders: t.items.find((i) => i.id === reminderItem)!.reminders },
          'PUT',
        )
      return write(path + '?version=' + version, t, 'PUT')
    }
    if (!version) db.value.trips.unshift(t)
    else
      Object.assign(
        db.value.trips.find((v) => v.id === t.id)!,
        t,
      )
    return true
  }
  function react(kind: 'follows' | 'likes' | 'favorites', id: string) {
    if (!online) return toggle(me.value[kind], id)
    const path = kind === 'follows' ? '/following/' + id : '/publications/' + id + '/' + kind
    void write(path + '?active=' + !me.value[kind].includes(id), undefined, 'PUT')
  }
  function markRead(id?: string) {
    const unread = messages.value.filter((m) => !m.read && (!id || m.id === id))
    if (online && unread.length) void write('/read', { ids: unread.map((m) => m.id) }, 'PUT')
    else for (const m of unread) m.read = true
  }
  if (!online) watch(db, (x) => save(x), { deep: true, immediate: true })
  else {
    const poll = () => {
      if (!document.hidden && !syncing.value) void refresh()
    }
    openLive(
      (ready) => (live.value = ready),
      () => {
        revision.value++
        poll()
      },
    )
    setInterval(poll, 8000)
    window.addEventListener('focus', poll)
    document.addEventListener('visibilitychange', poll)
    const report = (error: string) => {
      if (error) say('同步失败 · ' + error)
    }
    watch(
      () => JSON.stringify(settings()),
      () => saveDocument('settings', settings(), report),
    )
    let timer = 0
    const drafts = () => {
      clearTimeout(timer)
      timer = 0
      saveDocument('drafts', db.value.noteDrafts || {}, report)
    }
    watch(
      () => db.value.noteDrafts,
      () => {
        clearTimeout(timer)
        timer = window.setTimeout(drafts, 300)
      },
      { deep: true },
    )
    whenLeaving(() => {
      if (timer) drafts()
    })
  }
  check()
  setInterval(check, 10000)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) check()
  })
  window.addEventListener('focus', check)
  return {
    online,
    live,
    revision,
    writeError,
    write,
    markTrip,
    commitTrip,
    react,
    markRead,
    connection,
    refresh,
    syncing,
    likes,
    db,
    now,
    today,
    user,
    me,
    place,
    spot,
    feed,
    own,
    trips,
    messages,
    toast,
    jump,
    panel,
    context,
    point,
    responding,
    feeds,
    filters,
    failNext,
    say,
    open,
    notify,
    check,
    nextRide,
    reset,
    switchAccount,
    advance,
  }
})
