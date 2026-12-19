import { defineStore } from 'pinia'
import { ref } from 'vue'
import { account, request } from './api'
import { useStore } from './store'
export const audiences = [
  { id: 'community', name: '社区成员' },
  { id: 'public', name: '所有人，含未登录游客' },
  { id: 'followers', name: '关注我的人' },
  { id: 'personal', name: '仅自己' },
]
export const audienceName = (id?: string) => audiences.find((a) => a.id === id)?.name || '社区成员'
export interface Folder {
  id: string
  name: string
  posts: string[]
}
export interface Visit {
  kind: 'search' | 'place' | 'post'
  term: string
  at: number
}
type Library = { folders: Folder[]; history: Visit[] }
export const useLibrary = defineStore('library', () => {
  const s = useStore(),
    folders = ref<Folder[]>([]),
    history = ref<Visit[]>([]),
    error = ref('')
  let ticket = 0
  async function load() {
    if (!account) return
    const n = ++ticket
    try {
      const data = await request<Library>('/me/library')
      if (n !== ticket) return
      folders.value = data.folders
      history.value = data.history
      error.value = ''
    } catch (e) {
      error.value = (e as Error).message
    }
  }
  async function visit(kind: Visit['kind'], term: string) {
    if (!account || !term.trim()) return
    try {
      await request('/me/history', 'POST', { kind, term: term.trim().slice(0, 100) })
      await load()
    } catch (e) {
      error.value = (e as Error).message
    }
  }
  async function change(path: string, method = 'DELETE', body?: unknown) {
    try {
      await request('/me' + path, method, body)
      await load()
      return true
    } catch (e) {
      error.value = (e as Error).message
      return false
    }
  }
  async function file(folder: Folder, post: string) {
    if (
      await change(
        '/folders/' + folder.id + '/' + post + '?active=' + !folder.posts.includes(post),
        'PUT',
      )
    )
      await s.refresh()
  }
  return { folders, history, error, load, visit, change, file }
})
