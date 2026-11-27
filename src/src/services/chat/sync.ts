import { isAuthenticated, openLogin } from '../auth.js'
import * as db from './db.js'
import type { StoredFile } from './db.js'
import type { Message, Session, SessionSummary } from './types.js'

/**
 * 共享聊天同步层。
 *
 * 服务端是共享记录的汇聚点：
 * - 打开页面时 pull() 把服务端会话合并进本地 IndexedDB；
 * - 本地每次保存由 db 的 hook 推送到服务端（800ms 合并节流）；
 * - 其他设备的改动通过 SSE 推来，交给 store 更新界面。
 *
 * 消息按 id 求并集，因此两台设备同时发消息也不会互相覆盖。
 */

const clientId = (() => {
  try {
    const storageKey = 'dlc:client-id'
    const existing = sessionStorage.getItem(storageKey)
    if (existing) return existing
    const created =
      typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : Math.random().toString(36).slice(2) + Date.now().toString(36)
    sessionStorage.setItem(storageKey, created)
    return created
  } catch {
    return 'client-' + Math.random().toString(36).slice(2)
  }
})()

type RemoteHandlers = {
  session: (session: Session) => void
  delete: (id: string) => void
  clear: () => void
}

let handlers: RemoteHandlers = {
  session: () => {},
  delete: () => {},
  clear: () => {},
}

export const setRemoteHandlers = (next: Partial<RemoteHandlers>) => {
  handlers = { ...handlers, ...next }
}

const messageWeight = (message: Message): number => {
  if (message.role !== 'assistant') return 10
  const blocks = Array.isArray(message.blocks) ? message.blocks.length : 0
  const status =
    message.status === 'done'
      ? 30
      : message.status === 'streaming'
        ? 20
        : message.status === 'pending'
          ? 15
          : 5
  return blocks * 100 + status
}

const mergeMessage = (left: Message | undefined, right: Message): Message => {
  if (!left) return right
  if (left.role !== right.role) {
    return (right.createdAt || 0) >= (left.createdAt || 0) ? right : left
  }
  if (left.role !== 'assistant' || right.role !== 'assistant') {
    return (right.createdAt || 0) >= (left.createdAt || 0) ? right : left
  }
  const winner = messageWeight(right) >= messageWeight(left) ? right : left
  const loser = winner === right ? left : right
  const status =
    winner.status === 'done' || loser.status === 'done'
      ? 'done'
      : winner.status === 'error' && loser.status === 'error'
        ? 'error'
        : winner.status
  return {
    ...loser,
    ...winner,
    blocks: Array.isArray(winner.blocks) && winner.blocks.length ? winner.blocks : loser.blocks,
    status,
  }
}

/** 与服务端一致的合并规则：消息按 id 求并集，元数据取较新的一方。 */
export const mergeSession = (left: Session | undefined, right: Session): Session => {
  if (!left) return right
  const byId = new Map<string, Message>()
  for (const message of left.messages) {
    if (message && typeof message.id === 'string') byId.set(message.id, message)
  }
  for (const message of right.messages) {
    if (!message || typeof message.id !== 'string') continue
    byId.set(message.id, mergeMessage(byId.get(message.id), message))
  }
  const messages = [...byId.values()].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
  const newer = (right.updatedAt || 0) >= (left.updatedAt || 0) ? right : left
  const older = newer === right ? left : right
  const createdAt = Math.min(left.createdAt || Number.MAX_SAFE_INTEGER, right.createdAt || Number.MAX_SAFE_INTEGER)
  return {
    ...older,
    ...newer,
    id: left.id,
    title: newer.title || older.title || '新对话',
    createdAt: Number.isFinite(createdAt) ? createdAt : newer.createdAt || Date.now(),
    updatedAt: Math.max(left.updatedAt || 0, right.updatedAt || 0),
    messages,
  }
}

const queued = new Map<string, Session>()
let draining = false

const post = (url: string, body: unknown, keepalive = false) =>
  fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    keepalive,
  })

/** 串行上传：首次同步几百个会话时也不会同时打满服务器 */
const drain = async () => {
  if (draining) return
  draining = true
  let failed = false
  while (queued.size && !failed) {
    const entry = queued.entries().next().value as [string, Session] | undefined
    if (!entry) break
    const [id, session] = entry
    queued.delete(id)
    try {
      const response = await post('/api/sync/session', { session, clientId })
      if (response.status === 401) {
        openLogin()
        break
      }
    } catch {
      failed = true
      if (!queued.has(id)) queued.set(id, session)
    }
    if (!failed) await new Promise((resolve) => setTimeout(resolve, 35))
  }
  draining = false
  if (queued.size) setTimeout(() => void drain(), failed ? 3000 : 60)
}

/** 本端保存后排队上传；同一会话只保留最新一版 */
export const pushSession = (session: Session) => {
  queued.set(session.id, session)
  void drain()
}

export const pushDelete = (id: string) => {
  queued.delete(id)
  void post('/api/sync/session/delete', { id, clientId }).catch(() => {})
}

/** 导入替换历史前清空共享池，避免旧记录被再次合并回来 */
export const pushClear = async () => {
  queued.clear()
  try {
    await post('/api/sync/clear', { clientId })
  } catch {
    // 清空失败时仍继续导入，下一次打开会以服务端记录为准
  }
}

/** 汇报一条会话的变化，历史导入/清空后调用 */
export const pushAll = (sessions: Session[]) => {
  for (const session of sessions) pushSession(session)
}

const SYNC_VERSION_KEY = 'dlc:sync-version'

const writeSyncVersion = (version: number) => {
  try {
    localStorage.setItem(SYNC_VERSION_KEY, String(version))
  } catch {
    // 隐私模式下不可写，下次仍全量同步
  }
}

/**
 * 打开页面时增量拉取服务端记录。
 * 首次同步（或本地没有记录）时全量拉取，并把浏览器里的旧记录汇入共享池。
 */
/** 只拉会话标题列表，正文等用户点开某个会话时再单独获取 */
export const pull = async (): Promise<void> => {
  if (!isAuthenticated()) throw new Error('未登录')
  const response = await fetch('/api/sync/summaries', { headers: { accept: 'application/json' } })
  if (response.status === 401) {
    openLogin()
    throw new Error('未登录')
  }
  if (!response.ok) throw new Error('共享记录加载失败')
  const data = (await response.json()) as {
    version?: number
    sessions?: SessionSummary[]
    deleted?: Record<string, number>
  }
  const sessions = Array.isArray(data.sessions) ? data.sessions : []
  await db.upsertSummaries(sessions)
  for (const id of Object.keys(data.deleted || {})) {
    handlers.delete(id)
  }
  writeSyncVersion(typeof data.version === 'number' ? data.version : 0)
}

/** 点击会话时按需从服务器取正文 */
export const fetchSession = async (id: string): Promise<Session | undefined> => {
  const response = await fetch('/api/sync/session/' + encodeURIComponent(id))
  if (response.status === 401) {
    openLogin()
    return undefined
  }
  if (!response.ok) return undefined
  const data = (await response.json()) as { session?: Session }
  return data.session
}

let source: EventSource | null = null

export const start = () => {
  if (source || !isAuthenticated()) return
  source = new EventSource('/api/sync/events')
  source.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data) as {
        type?: string
        origin?: string
        session?: Session
        id?: string
      }
      if (data.origin && data.origin === clientId) return
      if (data.type === 'session' && data.session) handlers.session(data.session)
      else if (data.type === 'delete' && data.id) handlers.delete(data.id)
      else if (data.type === 'clear') handlers.clear()
    } catch {
      // 忽略无法解析的帧
    }
  }
  source.onerror = () => {
    if (source?.readyState === EventSource.CLOSED) {
      void fetch('/api/me').then((response) => {
        if (response.status === 401) openLogin()
      })
    }
  }
}

/** 关闭页面前把还没发出的改动送出去 */
export const bindFlush = () => {
  const flushAll = () => {
    // 页面关闭时的 keepalive 请求数量有限，只送最近排队的 50 条
    const items = [...queued.values()].slice(-50)
    queued.clear()
    for (const session of items) {
      void post('/api/sync/session', { session, clientId }, true).catch(() => {})
    }
  }
  window.addEventListener('pagehide', flushAll)
  return () => window.removeEventListener('pagehide', flushAll)
}

/* ---------- 附件跨设备 ---------- */

const uploading = new Set<string>()
const uploadFailed = new Set<string>()

/** 本地新增附件后上传到服务器；视频/大文件超过服务端上限时直接跳过 */
export const uploadFile = async (file: StoredFile) => {
  if (!file?.blob || uploading.has(file.id) || uploadFailed.has(file.id)) return
  if (file.blob.size > 30 * 1024 * 1024) return
  uploading.add(file.id)
  try {
    const response = await fetch('/api/sync/file?id=' + encodeURIComponent(file.id), {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: file.blob,
    })
    if (!response.ok) {
      uploadFailed.add(file.id)
      setTimeout(() => uploadFailed.delete(file.id), 30_000)
    }
  } catch {
    uploadFailed.add(file.id)
    setTimeout(() => uploadFailed.delete(file.id), 30_000)
  } finally {
    uploading.delete(file.id)
  }
}

const downloading = new Map<string, Promise<Blob | undefined>>()

/** 打开附件时按需补齐：本地没有就去服务器拉一次并缓存进 IndexedDB */
export const ensureFile = (id: string): Promise<Blob | undefined> => {
  const existing = downloading.get(id)
  if (existing) return existing
  const task = (async () => {
    const local = await db.loadFile(id)
    if (local) return local
    const response = await fetch('/api/sync/file/' + encodeURIComponent(id))
    if (!response.ok) return undefined
    const blob = await response.blob()
    await db.withRemoteApply(() => db.saveFiles([{ id, blob }]))
    return blob
  })().finally(() => downloading.delete(id))
  downloading.set(id, task)
  return task
}

db.setSyncHooks({
  save: (session) => pushSession(session),
  delete: (id) => pushDelete(id),
  file: (file) => void uploadFile(file),
})
