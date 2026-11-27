import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'
import { DATA_DIR, atomicWriteFile } from './config.mjs'

/** 每条会话单独一个文件，避免一次保存重写整库；index.json 只存列表元数据。 */
const CHATS_DIR = path.join(DATA_DIR, 'chats')
const INDEX_FILE = path.join(CHATS_DIR, 'index.json')
const LEGACY_FILE = path.join(DATA_DIR, 'chats.json')
const MAX_SESSION_BYTES = 8 * 1024 * 1024
const MAX_SESSIONS = 5000

mkdirSync(CHATS_DIR, { recursive: true, mode: 0o700 })

const keyOf = (id) => createHash('sha256').update(String(id)).digest('hex')
const sessionFile = (id) => path.join(CHATS_DIR, keyOf(id) + '.json')

let index = null
let broadcaster = () => {}

const blankIndex = () => ({ version: 0, updatedAt: 0, sessions: {}, deleted: {} })

const writeIndex = () => {
  if (index) atomicWriteFile(INDEX_FILE, JSON.stringify(index))
}

/** 一次性把旧版单文件 chats.json 拆成每会话一个文件 */
const migrateLegacy = () => {
  if (!existsSync(LEGACY_FILE)) return
  console.log('[store] 正在迁移旧版 chats.json ...')
  try {
    const legacy = JSON.parse(readFileSync(LEGACY_FILE, 'utf8'))
    index = blankIndex()
    index.deleted = legacy.deleted && typeof legacy.deleted === 'object' ? legacy.deleted : {}
    for (const [id, session] of Object.entries(legacy.sessions || {})) {
      if (!session || typeof session.id !== 'string') continue
      try {
        const json = JSON.stringify(session)
        if (json.length > MAX_SESSION_BYTES) continue
        writeFileSync(sessionFile(id), json, { mode: 0o600 })
        index.version += 1
        index.sessions[id] = {
          title: session.title || '新对话',
          createdAt: session.createdAt || Date.now(),
          updatedAt: session.updatedAt || Date.now(),
          messages: Array.isArray(session.messages) ? session.messages.length : 0,
          rev: index.version,
        }
      } catch {
        // 跳过无法序列化的条目
      }
    }
    index.updatedAt = Date.now()
    writeIndex()
    renameSync(LEGACY_FILE, LEGACY_FILE + '.migrated')
    console.log('[store] 迁移完成: ' + Object.keys(index.sessions).length + ' 个会话')
  } catch (error) {
    console.error('[store] 迁移失败', error)
    index = blankIndex()
  }
}

const loadIndex = () => {
  if (index) return index
  if (existsSync(INDEX_FILE)) {
    try {
      index = JSON.parse(readFileSync(INDEX_FILE, 'utf8'))
    } catch {
      index = blankIndex()
    }
    if (!index.sessions || typeof index.sessions !== 'object') index.sessions = {}
    if (!index.deleted || typeof index.deleted !== 'object') index.deleted = {}
    if (typeof index.version !== 'number') index.version = 0
  } else {
    index = blankIndex()
    migrateLegacy()
  }
  return index
}

const readSession = (id) => {
  try {
    return JSON.parse(readFileSync(sessionFile(id), 'utf8'))
  } catch {
    return null
  }
}

export const setBroadcaster = (fn) => {
  broadcaster = typeof fn === 'function' ? fn : () => {}
}

const messageWeight = (message) => {
  if (!message) return -1
  if (message.role !== 'assistant') return 10
  const blocks = Array.isArray(message.blocks) ? message.blocks.length : 0
  const status =
    message.status === 'done' ? 30 : message.status === 'streaming' ? 20 : message.status === 'pending' ? 15 : 5
  return blocks * 100 + status
}

const mergeMessage = (left, right) => {
  if (!left) return right
  if (!right) return left
  if (left.role !== right.role) {
    return (right.createdAt || 0) >= (left.createdAt || 0) ? right : left
  }
  if (left.role !== 'assistant') {
    return { ...left, ...((right.createdAt || 0) >= (left.createdAt || 0) ? right : left) }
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

export const mergeSession = (left, right) => {
  if (!left) return right
  if (!right) return left
  const byId = new Map()
  for (const message of Array.isArray(left.messages) ? left.messages : []) {
    if (message && typeof message.id === 'string') byId.set(message.id, message)
  }
  for (const message of Array.isArray(right.messages) ? right.messages : []) {
    if (!message || typeof message.id !== 'string') continue
    byId.set(message.id, mergeMessage(byId.get(message.id), message))
  }
  const messages = [...byId.values()].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
  const newer = (right.updatedAt || 0) >= (left.updatedAt || 0) ? right : left
  const older = newer === right ? left : right
  const createdAtCandidates = [left.createdAt, right.createdAt].filter((value) => typeof value === 'number')
  return {
    ...older,
    ...newer,
    id: left.id,
    title: newer.title || older.title || '新对话',
    createdAt: createdAtCandidates.length ? Math.min(...createdAtCandidates) : newer.createdAt || Date.now(),
    updatedAt: Math.max(left.updatedAt || 0, right.updatedAt || 0),
    messages,
  }
}

const validSession = (session) => {
  if (!session || typeof session !== 'object') return false
  if (typeof session.id !== 'string' || !session.id || session.id.length > 200) return false
  if (!Array.isArray(session.messages)) return false
  try {
    return JSON.stringify(session).length <= MAX_SESSION_BYTES
  } catch {
    return false
  }
}

/**
 * since 为上次同步的版本号；0 表示全量。
 * 全量时分页返回（offset + limit），避免一次读取几百个会话阻塞事件循环。
 */
export const snapshot = (sinceVersion = 0, offset = 0, limit = 0) => {
  const data = loadIndex()
  const since = Number(sinceVersion) || 0
  const deleted = {}
  for (const [id, rev] of Object.entries(data.deleted)) {
    if (!since || Number(rev) > since) deleted[id] = rev
  }
  if (since) {
    const sessions = []
    for (const [id, meta] of Object.entries(data.sessions)) {
      if (data.deleted[id]) continue
      if ((meta.rev || 0) <= since) continue
      const session = readSession(id)
      if (session) sessions.push(session)
    }
    return {
      version: data.version,
      updatedAt: data.updatedAt,
      sessions,
      deleted,
      total: sessions.length,
      nextOffset: null,
    }
  }
  const ids = Object.keys(data.sessions)
    .filter((id) => !data.deleted[id])
    .sort(
      (a, b) =>
        (data.sessions[b].updatedAt || 0) - (data.sessions[a].updatedAt || 0) || a.localeCompare(b)
    )
  const start = Math.max(0, Number(offset) || 0)
  const pageSize = limit
    ? Math.min(Math.max(Number(limit) || 0, 1), 200)
    : Math.max(ids.length, 1)
  const slice = ids.slice(start, start + pageSize)
  const sessions = slice.map(readSession).filter(Boolean)
  const nextOffset = start + pageSize < ids.length ? start + pageSize : null
  return {
    version: data.version,
    updatedAt: data.updatedAt,
    sessions,
    deleted,
    total: ids.length,
    nextOffset,
  }
}

export const upsertSession = (session, origin) => {
  if (!validSession(session)) return { ok: false, error: 'invalid session' }
  const data = loadIndex()
  if (Object.keys(data.sessions).length >= MAX_SESSIONS && !data.sessions[session.id]) {
    return { ok: false, error: 'too many sessions' }
  }
  const deletedAt = data.deleted[session.id]
  if (deletedAt && (session.updatedAt || 0) <= Number(deletedAt)) {
    return { ok: false, deleted: true }
  }
  const existing = readSession(session.id)
  const merged = existing ? mergeSession(existing, session) : session
  const json = JSON.stringify(merged)
  if (json.length > MAX_SESSION_BYTES) return { ok: false, error: 'session too large' }
  writeFileSync(sessionFile(session.id), json, { mode: 0o600 })
  data.version += 1
  data.sessions[session.id] = {
    title: merged.title || '新对话',
    createdAt: merged.createdAt || Date.now(),
    updatedAt: merged.updatedAt || Date.now(),
    messages: merged.messages.length,
    rev: data.version,
  }
  data.updatedAt = Date.now()
  writeIndex()
  broadcaster({ type: 'session', session: merged, origin })
  return { ok: true, session: merged, version: data.version }
}

export const removeSession = (id, origin) => {
  const data = loadIndex()
  rmSync(sessionFile(id), { force: true })
  delete data.sessions[id]
  data.version += 1
  data.deleted[id] = data.version
  data.updatedAt = Date.now()
  writeIndex()
  broadcaster({ type: 'delete', id, origin })
  return true
}

export const clearAll = (origin) => {
  const data = loadIndex()
  for (const id of Object.keys(data.sessions)) {
    rmSync(sessionFile(id), { force: true })
    data.version += 1
    data.deleted[id] = data.version
  }
  data.sessions = {}
  data.updatedAt = Date.now()
  writeIndex()
  broadcaster({ type: 'clear', origin })
  return true
}

/** 会话列表只返回标题等元数据，正文按需单独获取 */
export const summaries = () => {
  const data = loadIndex()
  return {
    version: data.version,
    updatedAt: data.updatedAt,
    sessions: Object.entries(data.sessions)
      .filter(([id]) => !data.deleted[id])
      .map(([id, meta]) => ({
        id,
        title: meta.title,
        createdAt: meta.createdAt,
        updatedAt: meta.updatedAt,
      })),
    deleted: data.deleted,
  }
}

export const getSession = (id) => readSession(id)

export const stats = () => {
  const data = loadIndex()
  return {
    sessions: Object.keys(data.sessions).length,
    messages: Object.values(data.sessions).reduce((total, meta) => total + (meta.messages || 0), 0),
    version: data.version,
    updatedAt: data.updatedAt,
    bytes: 0,
  }
}
