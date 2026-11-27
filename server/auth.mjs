import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { DATA_DIR, atomicWriteFile, getSecret } from './config.mjs'

const DEVICES_FILE = path.join(DATA_DIR, 'devices.json')
const COOKIE_NAME = 'dlc_session'
/** 180 天 */
export const COOKIE_MAX_AGE = 180 * 24 * 60 * 60
/** 过期设备记录再保留 7 天，方便后台看到「已到期」 */
const RETAIN_EXPIRED_MS = 7 * 24 * 60 * 60 * 1000

let store = null
let saveTimer = null

const load = () => {
  if (store) return store
  if (existsSync(DEVICES_FILE)) {
    try {
      const parsed = JSON.parse(readFileSync(DEVICES_FILE, 'utf8'))
      store = parsed && typeof parsed === 'object' && parsed.sessions ? parsed : { sessions: {} }
    } catch {
      store = { sessions: {} }
    }
  } else {
    store = { sessions: {} }
  }
  return store
}

const saveNow = () => {
  saveTimer = null
  atomicWriteFile(DEVICES_FILE, JSON.stringify(load(), null, 2))
}

const saveSoon = () => {
  if (!saveTimer) saveTimer = setTimeout(saveNow, 1500)
}

const sign = (sid) => createHmac('sha256', getSecret()).update(sid).digest('hex')

const safeEqual = (a, b) => {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

export const parseCookies = (header) => {
  const out = {}
  if (!header) return out
  for (const part of String(header).split(';')) {
    const index = part.indexOf('=')
    if (index === -1) continue
    const key = part.slice(0, index).trim()
    const value = part.slice(index + 1).trim()
    if (key) out[key] = decodeURIComponent(value)
  }
  return out
}

export const clientIp = (req) => {
  const forwarded = req.headers['x-forwarded-for']
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim()
  }
  const raw = req.socket?.remoteAddress || ''
  return raw.startsWith('::ffff:') ? raw.slice(7) : raw
}

/** 极简 UA 描述，够后台认设备 */
export const describeUa = (ua = '') => {
  const browser =
    /Edg\//i.test(ua) ? 'Edge'
    : /OPR\//i.test(ua) ? 'Opera'
    : /Firefox\//i.test(ua) ? 'Firefox'
    : /Chrome\//i.test(ua) ? 'Chrome'
    : /Safari\//i.test(ua) ? 'Safari'
    : /curl\//i.test(ua) ? 'curl'
    : '未知浏览器'
  const os =
    /iPhone|iPad|iPod/i.test(ua) ? 'iOS'
    : /Android/i.test(ua) ? 'Android'
    : /Windows/i.test(ua) ? 'Windows'
    : /Mac OS X|Macintosh/i.test(ua) ? 'macOS'
    : /CrOS/i.test(ua) ? 'ChromeOS'
    : /Linux/i.test(ua) ? 'Linux'
    : '未知系统'
  const mobile = /Mobile|Android|iPhone|iPad/i.test(ua) ? '手机' : '电脑'
  return `${browser} · ${os} · ${mobile}`
}

const cleanupExpired = () => {
  const data = load()
  const cutoff = Date.now() - RETAIN_EXPIRED_MS
  let changed = false
  for (const [id, session] of Object.entries(data.sessions)) {
    if (session.expiresAt < cutoff) {
      delete data.sessions[id]
      changed = true
    }
  }
  if (changed) saveSoon()
}

export const createSession = (ua, ip) => {
  cleanupExpired()
  const data = load()
  const id = randomBytes(24).toString('base64url')
  const now = Date.now()
  data.sessions[id] = {
    id,
    createdAt: now,
    lastSeenAt: now,
    expiresAt: now + COOKIE_MAX_AGE * 1000,
    ua: String(ua || '').slice(0, 500),
    device: describeUa(ua),
    ip: String(ip || '').slice(0, 100),
  }
  saveSoon()
  return data.sessions[id]
}

export const readSession = (req) => {
  const raw = parseCookies(req.headers.cookie)[COOKIE_NAME]
  if (!raw) return null
  const dot = raw.lastIndexOf('.')
  if (dot <= 0) return null
  const sid = raw.slice(0, dot)
  const mac = raw.slice(dot + 1)
  if (!sid || !safeEqual(mac, sign(sid))) return null
  const data = load()
  const session = data.sessions[sid]
  if (!session) return null
  if (session.expiresAt <= Date.now()) {
    delete data.sessions[sid]
    saveSoon()
    return null
  }
  const now = Date.now()
  if (now - session.lastSeenAt > 60_000) {
    session.lastSeenAt = now
    saveSoon()
  }
  return session
}

export const sessionCookie = (sid, secure) =>
  [
    `${COOKIE_NAME}=${sid}.${sign(sid)}`,
    'Path=/',
    `Max-Age=${COOKIE_MAX_AGE}`,
    'HttpOnly',
    'SameSite=Lax',
    secure ? 'Secure' : '',
  ]
    .filter(Boolean)
    .join('; ')

export const clearCookie = () =>
  `${COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`

export const listDevices = (currentSid) => {
  cleanupExpired()
  return Object.values(load().sessions)
    .sort((a, b) => b.lastSeenAt - a.lastSeenAt)
    .map((session) => ({
      id: session.id,
      device: session.device,
      ua: session.ua,
      ip: session.ip,
      createdAt: session.createdAt,
      lastSeenAt: session.lastSeenAt,
      expiresAt: session.expiresAt,
      current: session.id === currentSid,
    }))
}

export const revokeSession = (sid) => {
  const data = load()
  const existed = Boolean(data.sessions[sid])
  delete data.sessions[sid]
  saveNow()
  return existed
}

export const revokeAll = (exceptSid) => {
  const data = load()
  let count = 0
  for (const id of Object.keys(data.sessions)) {
    if (exceptSid && id === exceptSid) continue
    delete data.sessions[id]
    count += 1
  }
  saveNow()
  return count
}

export const sessionCount = () => Object.keys(load().sessions).length
