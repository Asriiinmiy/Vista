import { ref, type ObjectDirective } from 'vue'
import { request } from './api'
import type { Post } from './model'

// Visibility is local to the feed. Don't mark preloaded rows, background tabs or covered cards.
type RecordView = () => void
const callbacks = new WeakMap<HTMLElement, RecordView>()
const visible = new Set<HTMLElement>()
const timers = new Map<HTMLElement, number>()
function stop(el: HTMLElement) {
  clearTimeout(timers.get(el))
  timers.delete(el)
}
function exposed(el: HTMLElement) {
  if (document.hidden || !el.isConnected) return false
  const r = el.getBoundingClientRect()
  return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
}
function start(el: HTMLElement) {
  if (timers.has(el) || !exposed(el)) return
  timers.set(
    el,
    window.setTimeout(() => {
      stop(el)
      if (exposed(el)) {
        callbacks.get(el)?.()
        forget(el)
      }
    }, 800),
  )
}
const observer = new IntersectionObserver(
  (rows) => {
    for (const row of rows) {
      const el = row.target as HTMLElement
      if (row.intersectionRatio >= 0.5) {
        visible.add(el)
        start(el)
      } else {
        visible.delete(el)
        stop(el)
      }
    }
  },
  { threshold: [0, 0.5, 0.75, 1] },
)
function resume() {
  for (const el of visible) {
    if (exposed(el)) start(el)
    else stop(el)
  }
}
function forget(el: HTMLElement) {
  observer.unobserve(el)
  visible.delete(el)
  stop(el)
}
function activate(e: Event) {
  const el = e.currentTarget as HTMLElement
  callbacks.get(el)?.()
  forget(el)
}
function attach(el: HTMLElement, record?: RecordView) {
  if (!record) return
  callbacks.set(el, record)
  observer.observe(el)
  el.addEventListener('click', activate, true)
  el.addEventListener('auxclick', activate, true)
}
function detach(el: HTMLElement) {
  forget(el)
  callbacks.delete(el)
  el.removeEventListener('click', activate, true)
  el.removeEventListener('auxclick', activate, true)
}
export const vImpression: ObjectDirective<HTMLElement, RecordView | undefined> = {
  mounted: (el, b) => attach(el, b.value),
  updated(el, b) {
    if (!!b.value !== !!b.oldValue) {
      detach(el)
      attach(el, b.value)
    }
  },
  unmounted: detach,
}
document.addEventListener('visibilitychange', resume)
document.addEventListener('scroll', resume, { passive: true })
document.addEventListener('close', resume, true)
if (import.meta.hot)
  import.meta.hot.dispose(() => {
    document.removeEventListener('visibilitychange', resume)
    document.removeEventListener('scroll', resume)
    document.removeEventListener('close', resume, true)
    observer.disconnect()
    for (const el of visible) stop(el)
  })

export const refreshDiscovery = ref(0)
const memory = new Map<string, Set<string>>()
const sending = new Set<string>()
const dirty = new Map<string, Set<string>>()
function read(key: string) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '[]')
    return new Set<string>(Array.isArray(value) ? value.filter((v) => typeof v === 'string') : [])
  } catch {
    return new Set<string>()
  }
}
function save(key: string, set: Set<string>) {
  try {
    localStorage.setItem(key, JSON.stringify([...set]))
  } catch {
    /* Session memory still prevents repeats. */
  }
}
export function impressions(user: string, online: boolean) {
  const key = 'Vista:seen:' + (online ? 'pending:' : 'demo:') + user
  const known = memory.get(key) || read(key)
  memory.set(key, known)
  const pending = dirty.get(key) || read(key)
  dirty.set(key, pending)
  let timer = 0
  async function flush() {
    if (!online || !pending.size || sending.has(key)) return
    sending.add(key)
    try {
      while (pending.size) {
        const ids = Array.from(pending).slice(0, 100)
        await request('/me/discovery/seen', 'POST', ids)
        for (const id of ids) pending.delete(id)
        save(key, pending)
      }
    } catch {
      /* Retain pending IDs across reloads until the next successful sync. */
    } finally {
      sending.delete(key)
    }
  }
  function mark(id: string) {
    if (known.has(id)) return
    known.add(id)
    if (!online) return save(key, known)
    pending.add(id)
    save(key, pending)
    if (!timer)
      timer = window.setTimeout(() => {
        timer = 0
        void flush()
      }, 160)
  }
  function snapshot(posts: Post[]) {
    for (const id of read(key)) known.add(id)
    for (const p of posts) if (p.seen) known.add(p.id)
    return new Set(known)
  }
  void flush()
  return { mark, snapshot, flush }
}

// Preserve the exact list when navigating back to an existing history entry.
type Batch = { exclude: Set<string>; order: string[] }
const entries = new Map<string, Batch>()
export function feedBatch(user: string, posts: Post[], seen: Set<string>, force = false) {
  let entry = history.state?.vistaFeed
  if (!entry || force || !entries.has(entry)) {
    entry = user + '-' + performance.now() + '-' + Math.random()
    history.replaceState({ ...history.state, vistaFeed: entry }, '')
    const fresh = posts.filter((p) => !seen.has(p.id)).map((p) => p.id)
    // Vary only the leading recommendations, keeping the ranked long tail intact.
    try {
      const key = 'Vista:lead:' + user
      const previous = sessionStorage.getItem(key)
      if (previous === fresh[0] && fresh.length > 1) {
        const lead = fresh.shift()!
        fresh.splice(Math.min(5, fresh.length), 0, lead)
      }
      if (fresh.length) sessionStorage.setItem(key, fresh[0])
    } catch {
      /* Restricted storage. */
    }
    entries.set(entry, { exclude: seen, order: fresh })
    if (entries.size > 20) entries.delete(entries.keys().next().value!)
  }
  return entries.get(entry)!
}
