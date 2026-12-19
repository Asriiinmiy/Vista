import { ask } from './confirm'
import type { Place, User, State } from './model'

type Account = Required<Pick<User, 'id' | 'name' | 'avatar' | 'bio' | 'interests' | 'hiddenTopics'>> & {
  username: string
}
const tokenKey = 'Vista:access'
export let account: Account | undefined
export let catalog: Place[] | undefined
export let sessionMessage = ''
let token = ''

export async function request<T = void>(path: string, method = 'GET', data?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch('/api/v1' + path, {
      method,
      signal: AbortSignal.timeout(
        path === '/me/assistant/plan' ? 95000 : method === 'GET' ? 6000 : 12000,
      ),
      headers: {
        ...(data ? { 'Content-Type': 'application/json' } : {}),
        ...(token && path.startsWith('/me') ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: data ? JSON.stringify(data) : undefined,
    })
  } catch {
    throw Error('暂时无法连接服务，请检查网络后再试。')
  }
  if (!response.ok) {
    if (response.status === 429 && path === '/me/assistant/plan')
      throw Error('今日模型额度已用完，可切换到规则规划。')
    if (response.status === 422 && path === '/me/assistant/plan')
      throw Error('模型暂时不可用或方案未通过校验，已退还额度。可切回规则规划。')
    if (response.status === 429) throw Error('尝试次数过多，请在 5 分钟后重试。')
    if (response.status === 409 && path === '/me/close')
      throw Error('你仍有其他成员在组的招募。请先转让小组或请成员退出。')
    if (response.status === 401 && path === '/auth/recover')
      throw Error('用户名或恢复码有误，或此码已失效。')
    if (response.status === 401 && ['/me/password', '/me/recovery', '/me/close'].includes(path))
      throw Error('当前密码有误或登录已过期。')
    if (
      response.status === 401 &&
      account &&
      path.startsWith('/me') &&
      path !== '/me/sessions/current'
    ) {
      clearSession('会话已结束，请重新登录。')
    }
    if (response.status === 409 && path === '/me/folders') throw Error('已有同名收藏夹，请换个名称。')
    if (response.status === 409)
      throw Error(
        path === '/auth/register'
          ? '这个用户名已被使用。'
          : path.startsWith('/me/teams')
            ? '招募状态已变化，请检查名额和申请进度。'
            : '其他窗口有更新，请保留输入并刷新。',
      )
    if (response.status === 403 || response.status === 404) throw Error('内容已失效或无权执行此操作。')
    if (response.status === 401)
      throw Error(path === '/auth/login' ? '用户名或密码不正确。' : '登录已过期，请重新登录。')
    if (response.status === 400) throw Error('输入格式有误，请检查后重试。')
    throw Error('服务暂时不可用，请稍后重试。')
  }
  const text = await response.text()
  return (text ? JSON.parse(text) : undefined) as T
}
export async function startSession() {
  try {
    sessionMessage = sessionStorage.getItem('Vista:sessionMessage') || ''
    sessionStorage.removeItem('Vista:sessionMessage')
    token = sessionStorage.getItem(tokenKey) || ''
  } catch {
    sessionMessage = '浏览器限制了会话存储。'
  }
  const places = request<Place[]>('/places')
    .then((data) => {
      if (Array.isArray(data) && data.length) catalog = data
    })
    .catch(() => {})
  await Promise.all([
    places,
    token &&
      request<Account>('/me')
        .then(async (data) => {
          const [state, docs] = await Promise.all([
            workspace(),
            request<Documents>('/me/documents'),
            places,
          ])
          if (!catalog) throw Error()
          initial = state
          documents = docs
          account = data
          let last = 0
          const renew = async () => {
            if (document.hidden || !token || Date.now() - last < 45 * 60000) return
            last = Date.now()
            try {
              const res = await request<{ token: string }>('/me/renew', 'POST')
              if (token) {
                token = res.token
                sessionStorage.setItem(tokenKey, token)
              }
            } catch {
              last = 0
            }
          }
          void renew()
          setInterval(renew, 60000)
          document.addEventListener('visibilitychange', renew)
        })
        .catch(() => {
          sessionMessage = '登录已过期或连接中断，当前为本机演示。'
          token = ''
          sessionStorage.removeItem(tokenKey)
        }),
  ])
}
export async function signIn(mode: 'login' | 'register', username: string, password: string) {
  const res = await request<{ token: string }>('/auth/' + mode, 'POST', { username, password })
  sessionStorage.setItem(tokenKey, res.token)
  location.reload()
}
export async function signOut() {
  flushDrafts?.()
  await Promise.all(Object.values(writes))
  if (
    Object.keys(failures).length &&
    !(await ask('仍有未同步的修改，退出后会丢失。确定退出？', '退出登录'))
  )
    return
  for (const key of Object.keys(failures) as (keyof Documents)[]) delete failures[key]
  try {
    await request('/me/sessions/current', 'DELETE')
  } catch {
    /* Local sign-out still clears the token when offline. */
  }
  clearSession()
}
export function clearSession(message = '') {
  token = ''
  sessionStorage.removeItem(tokenKey)
  if (message) sessionStorage.setItem('Vista:sessionMessage', message)
  location.replace('/settings/account')
}
export async function changeAccount(
  data: Pick<Account, 'name' | 'bio' | 'avatar'> | Pick<Account, 'interests' | 'hiddenTopics'>,
) {
  const fresh = await request<Account>('interests' in data ? '/me/preferences' : '/me', 'PUT', data)
  account = fresh
  return fresh
}

type Workspace = Pick<
  State,
  'users' | 'discussions' | 'posts' | 'observations' | 'mates' | 'trips' | 'messages'
>
export const workspace = () => request<Workspace>('/me/workspace')
export let initial: Workspace | undefined
type Documents = {
  journal?: { revision: number; data: import('./journal').Library }
  drafts?: { revision: number; data: State['noteDrafts'] }
  settings?: { revision: number; data: Partial<User> }
}
export let documents: Documents = {}
const writes: Partial<Record<keyof Documents, Promise<void>>> = {}
const failures: Partial<Record<keyof Documents, string>> = {}
let pending = 0
let flushDrafts: (() => void) | undefined
export function whenLeaving(flush: () => void) {
  flushDrafts = flush
}
window.addEventListener('beforeunload', (e) => {
  flushDrafts?.()
  if (pending || Object.keys(failures).length) {
    e.preventDefault()
    e.returnValue = true
  }
})
export function saveDocument(kind: keyof Documents, value: unknown, report: (error: string) => void) {
  if (!account) return
  const snapshot = JSON.parse(JSON.stringify(value))
  pending++
  writes[kind] = (writes[kind] || Promise.resolve()).then(async () => {
    try {
      const result = await request<{ revision: number; data: unknown }>(
        '/me/documents/' + kind + '?revision=' + (documents[kind]?.revision || 0),
        'PUT',
        snapshot,
      )
      Object.assign(documents, { [kind]: result })
      delete failures[kind]
      report('')
    } catch (e) {
      const msg = (e as Error).message
      failures[kind] = msg
      report(msg)
    } finally {
      pending--
    }
  })
}
export async function saved(kind: keyof Documents) {
  await writes[kind]
  return !failures[kind]
}
export async function normalizePhoto(file: File) {
  const bitmap = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  const ratio = Math.min(1, 2560 / Math.max(bitmap.width, bitmap.height))
  canvas.width = Math.max(1, Math.round(bitmap.width * ratio))
  canvas.height = Math.max(1, Math.round(bitmap.height * ratio))
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.93))
  if (!blob) throw Error('无法读取图片，请重选。')
  return blob
}
export async function uploadMedia(file: File, personal: boolean) {
  const blob = await normalizePhoto(file)
  const body = new FormData()
  body.append('file', blob, 'upload.jpg')
  const res = await fetch('/api/v1/me/media?personal=' + personal, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token },
    body,
    signal: AbortSignal.timeout(30000),
  })
  if (!res.ok) throw Error('图片上传失败，请检查登录状态和文件大小。')
  return (await res.json()).ref as string
}
export async function downloadMedia(ref: string) {
  const res = await fetch(
    (token ? '/api/v1/me/media/' : '/api/v1/explore/media/') + ref.split(':').at(-1),
    {
      headers: token ? { Authorization: 'Bearer ' + token } : {},
    },
  )
  if (!res.ok) throw Error('照片不可用')
  return res.blob()
}

export function openLive(status: (connected: boolean) => void, update: () => void) {
  let timer = 0,
    delay = 1000,
    heartbeat = 0,
    socket: WebSocket | undefined
  function connect() {
    if (!token || socket) return
    const ws = new WebSocket(
      (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/api/v1/live',
    )
    socket = ws
    ws.onopen = () => {
      ws.send(token)
      heartbeat = window.setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) ws.send(token)
      }, 45000)
    }
    ws.onmessage = ({ data }) => {
      if (data === 'ready') {
        delay = 1000
        status(true)
      }
      if (data === 'refresh') {
        clearTimeout(timer)
        timer = window.setTimeout(update, 80)
      }
    }
    ws.onclose = () => {
      clearInterval(heartbeat)
      socket = undefined
      status(false)
      if (token) window.setTimeout(connect, delay)
      delay = Math.min(delay * 2, 30000)
    }
  }
  window.addEventListener('pagehide', () => socket?.close())
  window.addEventListener('pageshow', connect)
  connect()
}

export async function assistantStream(
  thread: string,
  data: unknown,
  signal: AbortSignal,
  receive: (type: string, text: string) => void,
) {
  const res = await fetch('/api/v1/me/assistant/' + thread, {
    method: 'POST',
    body: JSON.stringify(data),
    signal,
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
  })
  if (!res.ok || !res.body)
    throw Error(
      res.status === 429
        ? '今日模型额度已用完，可切回站内整理。'
        : res.status === 409
          ? '对话有更新或已达 40 轮，请刷新或新建对话。'
          : '请求没有成功，请检查选择的内容和权限。',
    )
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = '',
    complete = false
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += value
      const lines = buffer.split('\n')
      buffer = lines.pop() || ''
      for (const line of lines)
        if (line.startsWith('data:')) {
          const event = JSON.parse(line.slice(5))
          if (event.type === 'error') throw Error(event.text)
          if (event.type === 'done') complete = true
          receive(event.type, event.text)
        }
    }
    if (!complete) throw Error('连接中断，重新打开对话可查看保存状态。')
  } finally {
    reader.releaseLock()
  }
}

export function sendComment(
  path: string,
  data: unknown,
  file: Blob | undefined,
  signal: AbortSignal,
  progress: (n: number) => void,
) {
  return new Promise<void>((resolve, reject) => {
    const body = new FormData(),
      req = new XMLHttpRequest()
    body.append('body', new Blob([JSON.stringify(data)], { type: 'application/json' }))
    if (file) body.append('file', file, 'attachment')
    req.open('POST', '/api/v1/me/discussion/' + path)
    req.timeout = 65000
    req.setRequestHeader('Authorization', 'Bearer ' + token)
    req.upload.onprogress = (e) => {
      if (e.lengthComputable) progress(Math.round((e.loaded * 100) / e.total))
    }
    const fail = () =>
      reject(
        Error(
          req.status === 503
            ? '视频服务暂不可用，可移除视频或稍后再试'
            : req.status === 400
              ? '无法发送，请检查附件格式或原评论是否还在'
              : req.status === 403 || req.status === 404
                ? '原内容已不可见'
                : '发送失败，已保留内容，请重试',
        ),
      )
    req.onerror = req.ontimeout = fail
    req.onabort = () => reject(Error('已停止上传，内容已保留'))
    req.onload = () => (req.status === 200 ? resolve() : fail())
    signal.addEventListener('abort', () => req.abort(), { once: true })
    req.send(body)
  })
}
export async function commentBlob(id: string, review = false) {
  const r = await fetch('/api/v1/me/comments/' + id + '/media?review=' + review, {
    headers: { Authorization: 'Bearer ' + token },
    signal: AbortSignal.timeout(30000),
  })
  if (!r.ok) throw Error()
  return r.blob()
}
