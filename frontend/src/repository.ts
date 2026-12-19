import { account, catalog, initial, documents, uploadMedia, downloadMedia } from './api'
import { addCommunitySamples } from './stories'
import { ref } from 'vue'
import { seed } from './seed'
import type { State } from './model'
import { uid } from './clock'
const key = () => 'Vista:v1',
  dbName = 'Vista:photos'
// Previous prototype data is read only when a Vista record is absent.
const legacyPrefix = 'trip-moment:'
export const temporary = ref(false)
export function read(): State {
  if (account && initial && catalog) {
    Object.assign(
      initial.users.find((u) => u.id === account!.id)!,
      account,
      documents.settings?.data,
    )
    return {
      ...initial,
      schemaVersion: 1,
      user: account.id,
      fixed: null,
      places: catalog,
      noteDrafts: documents.drafts?.data || {},
    }
  }
  const state = load()
  if (catalog && state.places.every((p) => catalog?.some((server) => server.id === p.id)))
    state.places = catalog
  return state
}
function load(): State {
  try {
    const data = JSON.parse(
      localStorage.getItem(key()) ?? localStorage.getItem(legacyPrefix + 'v1') ?? 'null',
    )
    if (
      data?.schemaVersion === 1 &&
      Array.isArray(data.users) &&
      data.users.some((u: { id: string }) => u.id === data.user)
    )
      return addCommunitySamples(data)
    if (data) temporary.value = true
  } catch {
    temporary.value = true
  }
  return seed()
}
export function save(state: State) {
  try {
    if (!temporary.value) localStorage.setItem(key(), JSON.stringify(state))
  } catch {
    temporary.value = true
  }
}
const cache = new Map<string, string>()
const publicPhotos = () => (account ? dbName + ':member:' + account.id : dbName)
export function blobOp(id: string, file?: Blob, database = publicPhotos(), remove = false) {
  return new Promise<Blob>((resolve, reject) => {
    const req = indexedDB.open(database, 1)
    req.onupgradeneeded = () => req.result.createObjectStore('images')
    req.onerror = req.onblocked = () => reject()
    req.onsuccess = () => {
      const db = req.result
      try {
        const tx = db.transaction('images', file || remove ? 'readwrite' : 'readonly')
        const store = tx.objectStore('images')
        const op = remove ? store.delete(id) : file ? store.put(file, id) : store.get(id)
        tx.oncomplete = () => resolve((file || op.result) as Blob)
        tx.onabort = tx.onerror = () => reject(tx.error)
      } catch (error) {
        reject(error)
      } finally {
        db.close()
      }
    }
  })
}
export async function upload(file: File) {
  if (account) return uploadMedia(file, false)
  const id = 'blob:' + uid()
  cache.set(id, URL.createObjectURL(file))
  try {
    await blobOp(id, file)
  } catch {
    temporary.value = true
  }
  return id
}
export async function src(name: string) {
  if (name.startsWith('media:')) {
    try {
      if (!cache.has(name)) cache.set(name, URL.createObjectURL(await downloadMedia(name)))
      return cache.get(name)!
    } catch {
      return '/fallback.svg'
    }
  }
  if (!name.startsWith('blob:')) return '/p/' + name + '.webp'
  try {
    if (!cache.has(name)) {
      let image = await blobOp(name)
      if (!account && !image && localStorage.getItem(legacyPrefix + 'v1')) {
        image = await blobOp(name, undefined, legacyPrefix + 'photos')
        if (image) {
          try {
            await blobOp(name, image)
          } catch {
            temporary.value = true
          }
        }
      }
      if (!image) return '/fallback.svg'
      cache.set(name, URL.createObjectURL(image))
    }
    return cache.get(name)!
  } catch {
    return '/fallback.svg'
  }
}
export function resetPhotos() {
  cache.forEach((v) => URL.revokeObjectURL(v))
  cache.clear()
  try {
    indexedDB.deleteDatabase(publicPhotos())
  } catch {
    temporary.value = true
  }
}
export async function simulate(fail = false) {
  await new Promise((resolve) => setTimeout(resolve, 320))
  if (fail) throw Error('演示请求失败，请重试')
}
export async function localJournalImage(id: string) {
  if (!account || !id.startsWith('private:' + account.id + ':'))
    throw Error('本机照片与当前账号不匹配。')
  const blob = await blobOp(id, undefined, dbName + ':journal')
  if (!(blob instanceof Blob)) throw Error('找不到本机原图。')
  return new File([blob], 'journal.jpg', { type: blob.type })
}
export function journalBlob(owner: string, id: string, file?: Blob, remove = false) {
  if (!id.startsWith('private:' + owner + ':')) throw Error('照片不可用')
  if (account) return downloadMedia(id)
  return blobOp(id, file, dbName + ':journal', remove)
}
