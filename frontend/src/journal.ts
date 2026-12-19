import { account, documents, saveDocument, uploadMedia, saved } from './api'
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useStore } from './store'
import { clone } from './travel'
import { uid, date, fmt, zone, instant } from './clock'
import { journalBlob, localJournalImage } from './repository'
import type { TripItem } from './model'

export type PhotoBlock = {
  kind: 'photo'
  id: string
  src: string
  caption: string
  tape: 'left' | 'right' | 'none'
}
export type Memo = {
  kind: 'memo'
  id: string
  text: string
  color: 'blue' | 'cream' | 'apricot'
  shape: 'strip' | 'square'
  photoId: string
}
export type Block = PhotoBlock | Memo | { kind: 'body'; id: string; text: string }
export interface Entry {
  id: string
  ownerId: string
  tripId: string | null
  tripItemId: string | null
  place: string
  day: string
  time: string
  zone: string
  stamp: boolean
  blocks: Block[]
  createdAt: number
  updatedAt: number
}
export interface Cover {
  title: string
  photo: string
}
export type Library = {
  trashUntil?: number
  version: 1
  entries: Entry[]
  covers: Record<string, Cover>
  drafts: Record<string, Entry>
  trash?: Entry
}
type Context = { tripId?: string | null; day?: string; place?: string; item?: TripItem }
export const photos = (e: Entry) => e.blocks.filter((b): b is PhotoBlock => b.kind === 'photo')
export const content = (e: Entry) => e.blocks.some((b) => b.kind === 'photo' || b.text.trim())
export const caption = (e: Entry) =>
  e.blocks.map((b) => (b.kind === 'photo' ? b.caption : b.text)).find((t) => t.trim()) ||
  e.place ||
  '一张照片'
export const photo = (src: string): PhotoBlock => ({
  id: uid(),
  kind: 'photo',
  src,
  caption: '',
  tape: 'left',
})
export const memo = (text = ''): Memo => ({
  id: uid(),
  kind: 'memo',
  text,
  color: 'apricot',
  shape: 'strip',
  photoId: '',
})
const body = (text = ''): Block => ({ kind: 'body', id: uid(), text })
export const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone || zone
const empty = (): Library => ({ version: 1, entries: [], drafts: {}, covers: {} })
function example(day: string, next: string) {
  const l = empty()
  const push = (d: string, time: string, place: string, blocks: Block[]) => {
    const at = instant(d, time)
    l.entries.push({
      id: uid(),
      ownerId: 'a',
      tripId: 'baisha',
      tripItemId: null,
      day: d,
      time,
      zone,
      place,
      blocks,
      stamp: time === '07:18',
      createdAt: at,
      updatedAt: at,
    })
  }
  push(day, '07:18', '民宿门口', [photo('roof'), body('起早了半小时，刚好看见第一束光落在山尖。')])
  const dog = photo('pup')
  dog.tape = 'right'
  push(day, '11:46', '巷口', [
    photo('door'),
    dog,
    { ...memo('它陪我们走完两条街，到了烤红薯摊就不走了。'), photoId: dog.id },
    body(),
  ])
  push(day, '17:20', '回程车上', [body('车上有人把今天的日落形容成一颗剥了一半的橘子。')])
  push(next, '15:34', '白沙老街', [photo('lane'), body()])
  return l
}
function media(l: Library) {
  const all = [...l.entries, ...Object.values(l.drafts), ...(l.trash ? [l.trash] : [])]
  return new Set(
    [
      ...all.flatMap((e) => photos(e).map((b) => b.src)),
      ...Object.values(l.covers).map((c) => c.photo),
    ].filter((k) => k.startsWith('private:')),
  )
}
export const useJournal = defineStore('journal', () => {
  const s = useStore(),
    library = ref(empty()),
    error = ref(''),
    editing = ref<Entry>(),
    restored = ref(false),
    focusMemo = ref(''),
    owner = computed(() => s.me.id)
  const entries = computed(() =>
    library.value.entries
      .filter((e) => e.ownerId === owner.value)
      .map((e) =>
        e.tripId && !s.trips.some((t) => t.id === e.tripId)
          ? { ...e, tripId: null, tripItemId: null }
          : e,
      ),
  )
  const recent = computed(() => [...entries.value].sort((a, b) => b.updatedAt - a.updatedAt))
  const covers = computed(() => library.value.covers),
    trash = computed(() => library.value.trash)
  const key = () => 'Vista:journal:v1:' + owner.value
  let previous: string | null = null,
    blocked = false,
    undoTimer = 0
  const fail = '本机存储失败，请检查剩余空间或浏览器权限。输入仍在当前窗口。'
  const pending = ref(false)
  let sequence = 0
  function syncRemote(next: Library) {
    pending.value = true
    const ticket = ++sequence
    saveDocument('journal', next, (message) => {
      if (ticket !== sequence) return
      pending.value = false
      error.value = message
      if (!message && documents.journal) library.value = documents.journal.data
    })
  }
  async function commit(next: Library) {
    if (!account) return persist(next)
    syncRemote(next)
    return saved('journal')
  }
  function persist(next: Library) {
    if (account) {
      library.value = next
      syncRemote(next)
      return true
    }
    try {
      if (blocked || previous !== localStorage.getItem(key())) {
        error.value = '手帐版本不兼容或其他窗口有更新，请保留输入并刷新。'
        return false
      }
      const json = JSON.stringify(next)
      localStorage.setItem(key(), json)
      previous = json
      error.value = ''
      const keep = media(next)
      for (const id of media(library.value)) if (!keep.has(id)) release(id)
      library.value = next
      return true
    } catch {
      error.value = fail
      return false
    }
  }
  function release(id: string) {
    if (account) return
    const user = owner.value
    journalBlob(user, id, undefined, true).catch(() => {
      if (owner.value === user) error.value = '未能清理本机照片，请检查存储权限。'
    })
  }
  function forget() {
    if (trash.value) {
      const l = clone(library.value)
      delete l.trash
      persist(l)
    }
  }
  watch(
    owner,
    (user) => {
      editing.value = undefined
      library.value = empty()
      blocked = false
      error.value = ''
      previous = null
      clearTimeout(undoTimer)
      if (account) {
        library.value = documents.journal?.data || empty()
        if (library.value.trash)
          undoTimer = window.setTimeout(
            forget,
            Math.max(0, (library.value.trashUntil || 0) - Date.now()),
          )
        return
      }
      try {
        previous = localStorage.getItem(key())
        if (previous) {
          const data: Library = JSON.parse(previous)
          if (
            data.version !== 1 ||
            [...data.entries, ...Object.values(data.drafts), ...(data.trash ? [data.trash] : [])].some(
              (e) => e.ownerId !== user,
            )
          )
            throw Error()
          library.value = data
          if (data.trash) undoTimer = window.setTimeout(forget, 15000)
        } else {
          const t = s.trips.find((t) => t.id === 'baisha')
          if (user === 'a' && t && t.days.length >= 2) {
            const l = example(t.days[0].date, t.days[1].date)
            if (!persist(l)) library.value = l
          }
        }
      } catch {
        blocked = true
        error.value = '此账号的手帐无法读取，原始数据已保留。请检查本机存储。'
      }
    },
    { immediate: true, flush: 'sync' },
  )
  function zoneFor(tripId: string | null, day?: string) {
    const t = s.trips.find((t) => t.id === tripId)
    if (!t) return localZone
    const items = t.items.filter(
      (i) => i.status !== '已取消' && (t.owner === owner.value || i.shareTime),
    )
    return (
      items.find((i) => i.date === day)?.zone ||
      items.find((i) => i.end && date(i.end, i.toZone) === day)?.toZone ||
      items[0]?.zone ||
      zone
    )
  }
  const unfinished = computed(() => Object.values(library.value.drafts).filter((e) => !e.createdAt))
  // Restore by destination, persist by identity so a day change cannot overwrite another draft.
  function begin(c: Context = {}, entry?: Entry, focus = '', resumeId?: string) {
    s.panel = ''
    if (entry && !entries.value.some((e) => e.id === entry.id && e.ownerId === entry.ownerId)) return
    const live = s.trips.filter((t) => t.days.some((d) => d.date === date(s.now, zoneFor(t.id, d.date))))
    const tripId = c.tripId !== undefined ? c.tripId : live.length === 1 ? live[0].id : null
    const z = c.item?.zone || zoneFor(tripId, c.day || s.today)
    const day = c.day || date(s.now, z)
    const draft = entry
      ? library.value.drafts[entry.id]
      : unfinished.value.find((e) =>
          resumeId
            ? e.id === resumeId
            : e.tripId === tripId &&
              e.day === day &&
              e.tripItemId === (c.item?.id || null) &&
              (!c.place || e.place === c.place),
        )
    restored.value = !!draft
    focusMemo.value = focus
    editing.value = clone(
      draft ||
        entry || {
          id: uid(),
          ownerId: owner.value,
          tripId,
          tripItemId: c.item?.id || null,
          day,
          time: fmt(s.now, 'HH:mm', z),
          zone: z,
          place: c.place || '',
          stamp: false,
          blocks: [body()],
          createdAt: 0,
          updatedAt: 0,
        },
    )
    const current = editing.value!
    if (current.tripId && !s.trips.some((t) => t.id === current.tripId)) {
      current.tripId = null
      current.tripItemId = null
    }
  }
  function draft(e: Entry, discard = false) {
    if (!editing.value || e.ownerId !== owner.value) return false
    const l = clone(library.value)
    if (l.drafts.new?.id === e.id) delete l.drafts.new
    if (discard) delete l.drafts[e.id]
    else l.drafts[e.id] = clone(e)
    return persist(l)
  }
  function save(e: Entry) {
    if (!content(e) || e.ownerId !== owner.value || !Number.isFinite(instant(e.day, e.time, e.zone)))
      return false
    const l = clone(library.value)
    if (l.drafts.new?.id === e.id) delete l.drafts.new
    delete l.drafts[e.id]
    const next = clone(e)
    next.blocks = next.blocks.filter((b) => b.kind !== 'memo' || b.text.trim())
    next.createdAt ||= Date.now()
    next.updatedAt = Date.now()
    l.entries = [next, ...l.entries.filter((x) => x.id !== e.id)]
    return commit(l)
  }
  function cover(id: string, c: Cover) {
    if (id !== 'loose' && !s.trips.some((t) => t.id === id)) return false
    const l = clone(library.value)
    l.covers[id] = clone(c)
    return commit(l)
  }
  async function remove(id: string) {
    const l = clone(library.value)
    const e = l.entries.find((e) => e.id === id)
    if (!e) return
    l.trash = e
    delete l.drafts[id]
    l.entries = l.entries.filter((e) => e.id !== id)
    if (await commit(l)) {
      clearTimeout(undoTimer)
      undoTimer = window.setTimeout(forget, 15000)
    }
  }
  async function undo() {
    const l = clone(library.value)
    if (!l.trash) return
    const e = l.trash
    l.entries.unshift(e)
    delete l.trash
    if (await commit(l)) {
      clearTimeout(undoTimer)
      return url(e)
    }
  }
  const url = (e: Entry) => '/journals/' + (e.tripId || 'loose') + '?day=' + e.day + '&entry=' + e.id
  const list = (id: string) =>
    entries.value
      .filter((e) => (e.tripId || 'loose') === id)
      .sort((a, b) => (a.day + a.time).localeCompare(b.day + b.time) || a.createdAt - b.createdAt)
  const title = (id: string) =>
    covers.value[id]?.title || s.trips.find((t) => t.id === id)?.name || '零散随记'
  const front = (id: string) => covers.value[id]?.photo || list(id).flatMap(photos)[0]?.src || ''
  async function upload(file: File) {
    if (!/^image\/(png|jpe?g|webp)$/i.test(file.type) || file.size > 15 * 1024 * 1024)
      throw Error('请选择 15 MB 以内的 JPG、PNG 或 WebP。')
    if (account) return uploadMedia(file, true)
    const user = owner.value,
      id = 'private:' + user + ':' + uid()
    const bitmap = await createImageBitmap(file).catch(() => {
      throw Error('图片无法打开，请重新选择。')
    })
    bitmap.close()
    try {
      await journalBlob(user, id, file)
    } catch {
      throw Error('照片尚未写入本机。请检查存储空间，再重新选择。')
    }
    if (owner.value !== user) throw Error('账号已切换')
    return id
  }
  function localEntries() {
    if (!account) return []
    try {
      const old = JSON.parse(localStorage.getItem(key()) || 'null') as Library | null
      if (!old || old.version !== 1 || !Array.isArray(old.entries)) return []
      return old.entries.filter(
        (e) =>
          e.ownerId === owner.value &&
          !library.value.drafts[e.id] &&
          !library.value.entries.some((item) => item.id === e.id) &&
          e.id !== trash.value?.id &&
          content(e),
      )
    } catch {
      return []
    }
  }
  async function importEntries(ids: string[]) {
    if (!account || pending.value || editing.value || !ids.length) return false
    const source = localEntries().filter((e) => ids.includes(e.id))
    if (!source.length || source.length !== ids.length) throw Error('本机手帐已变化，请重新检查。')
    const user = owner.value
    const uploaded = new Map<string, string>()
    for (const entry of source) {
      for (const block of photos(entry)) {
        if (!uploaded.has(block.src)) {
          if (!block.src.startsWith('private:' + user + ':'))
            throw Error('这笔记录含不属于本账号的照片。')
          uploaded.set(block.src, await upload(await localJournalImage(block.src)))
        }
        block.src = uploaded.get(block.src)!
      }
      if (entry.tripId && !s.trips.some((t) => t.id === entry.tripId)) {
        entry.tripId = null
        entry.tripItemId = null
      }
    }
    if (
      user !== owner.value ||
      pending.value ||
      editing.value ||
      source.some((e) => library.value.entries.some((x) => x.id === e.id) || library.value.drafts[e.id])
    )
      throw Error('手帐有变化，请重新检查。')
    const next = clone(library.value)
    next.entries.push(...source)
    return commit(next)
  }
  return {
    localEntries,
    importEntries,
    pending,
    entries,
    recent,
    covers,
    trash,
    error,
    editing,
    focusMemo,
    restored,
    begin,
    unfinished,
    draft,
    save,
    remove,
    undo,
    cover,
    url,
    list,
    title,
    front,
    upload,
    release,
    zoneFor,
  }
})
