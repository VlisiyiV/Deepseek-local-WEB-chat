#!/usr/bin/env node
import { createServer } from 'node:http'
import {
  createReadStream,
  createWriteStream,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
} from 'node:fs'
import { stat } from 'node:fs/promises'
import { request as httpsRequest } from 'node:https'
import { request as httpRequest } from 'node:http'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  DATA_DIR,
  getApiKey,
  getApiBaseUrl,
  getApiModel,
  getInitialPassword,
  isSetupRequired,
  loadConfig,
  setApiKey,
  setApiBaseUrl,
  setApiModel,
  setPassword,
  verifyPassword,
  getConfig,
} from './config.mjs'
import {
  COOKIE_MAX_AGE,
  clearCookie,
  clientIp,
  createSession,
  listDevices,
  readSession,
  revokeAll,
  revokeSession,
  sessionCookie,
} from './auth.mjs'
import {
  clearAll,
  getSession,
  removeSession,
  setBroadcaster,
  snapshot,
  stats,
  summaries,
  upsertSession,
} from './store.mjs'
import { adminPage, loginPage, setupPage } from './pages.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const argv = process.argv.slice(2)
const flag = (name, fallback) => {
  const index = argv.indexOf('--' + name)
  return index !== -1 && argv[index + 1] && !argv[index + 1].startsWith('--') ? argv[index + 1] : fallback
}

const PORT = Number(flag('port', process.env.PORT || 9781))
const ROOT = path.resolve(flag('root', path.join(here, '..', 'app')))
const FILES_DIR = path.join(DATA_DIR, 'files')
const MAX_FILE_BYTES = 30 * 1024 * 1024

mkdirSync(FILES_DIR, { recursive: true, mode: 0o700 })

/** 附件 ID 只作为逻辑键，落盘文件名用哈希，避免路径穿越 */
const fileKey = (id) => createHash('sha256').update(String(id)).digest('hex')
const validFileId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(id)

const clearFiles = () => {
  rmSync(FILES_DIR, { recursive: true, force: true })
  mkdirSync(FILES_DIR, { recursive: true, mode: 0o700 })
}
const HOST = flag('host', null)
const MAX_JSON_BODY = 12 * 1024 * 1024

loadConfig()

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
}

const gzipCache = new Map()

const securityHeaders = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'same-origin',
}

const sendJson = (res, status, body, extra = {}) => {
  const raw = Buffer.from(JSON.stringify(body))
  const acceptsGzip = /\bgzip\b/.test(String(res.req?.headers?.['accept-encoding'] || ''))
  if (acceptsGzip && raw.length > 1024) {
    const compressed = gzipSync(raw, { level: 6 })
    res.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'content-length': compressed.length,
      'content-encoding': 'gzip',
      vary: 'accept-encoding',
      'cache-control': 'no-store',
      ...securityHeaders,
      ...extra,
    })
    res.end(compressed)
    return
  }
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': raw.length,
    'cache-control': 'no-store',
    ...securityHeaders,
    ...extra,
  })
  res.end(raw)
}

const readBody = (req) =>
  new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_JSON_BODY) {
        reject(Object.assign(new Error('请求体过大'), { status: 413 }))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })

const readJson = async (req) => {
  const body = await readBody(req)
  if (!body.length) return {}
  try {
    return JSON.parse(body.toString('utf8'))
  } catch {
    throw Object.assign(new Error('JSON 格式错误'), { status: 400 })
  }
}

const isSecure = (req) =>
  Boolean(req.socket.encrypted) || String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https'

/** 同源校验，配合 SameSite=Lax 防 CSRF */
const sameOrigin = (req) => {
  const origin = req.headers.origin
  if (!origin) return true
  try {
    const url = new URL(origin)
    return url.host === req.headers.host
  } catch {
    return false
  }
}

const loginAttempts = new Map()
const checkLoginLimit = (ip) => {
  const record = loginAttempts.get(ip)
  if (!record) return true
  if (record.resetAt <= Date.now()) {
    loginAttempts.delete(ip)
    return true
  }
  return record.count < 5
}
const noteLoginFailure = (ip) => {
  const now = Date.now()
  const record = loginAttempts.get(ip)
  if (!record || record.resetAt <= now) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 5 * 60 * 1000 })
    return
  }
  record.count += 1
}
const clearLoginFailures = (ip) => loginAttempts.delete(ip)

const sseClients = new Set()
setBroadcaster((event) => {
  const payload = 'data: ' + JSON.stringify(event) + '\n\n'
  for (const response of sseClients) {
    try {
      response.write(payload)
    } catch {
      sseClients.delete(response)
    }
  }
})

const sseHeartbeat = setInterval(() => {
  for (const response of sseClients) {
    try {
      response.write(': ping\n\n')
    } catch {
      sseClients.delete(response)
    }
  }
}, 25_000)
sseHeartbeat.unref?.()

const injectBoot = (html, authenticated) =>
  html.replace(
    '<head>',
    '<head><script>window.__DLC_MANAGED__=true;window.__DLC_AUTH__=' +
      (authenticated ? 'true' : 'false') +
      '</script>'
  )

const serveFile = async (req, res, pathname, authenticated = false) => {
  let filePath = path.join(ROOT, path.normalize(pathname).replace(/^([/\\])+/, ''))
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403).end('Forbidden')
    return
  }
  let info = await stat(filePath).catch(() => null)
  if (info?.isDirectory()) {
    filePath = path.join(filePath, 'index.html')
    info = await stat(filePath).catch(() => null)
  }
  if (!info?.isFile()) {
    if (path.extname(pathname)) {
      res.writeHead(404, { ...securityHeaders, 'content-type': 'text/plain; charset=utf-8' }).end('Not found')
      return
    }
    filePath = path.join(ROOT, 'index.html')
    info = await stat(filePath).catch(() => null)
    if (!info?.isFile()) {
      res.writeHead(404, { ...securityHeaders, 'content-type': 'text/plain; charset=utf-8' }).end('Not found')
      return
    }
  }
  const ext = path.extname(filePath).toLowerCase()
  const isHtml = ext === '.html'
  const headers = {
    'content-type': MIME[ext] || 'application/octet-stream',
    'cache-control': isHtml ? 'no-cache' : 'public, max-age=31536000, immutable',
    ...securityHeaders,
  }
  const acceptsGzip = /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''))
  if (isHtml) {
    let html = readFileSync(filePath, 'utf8')
    html = injectBoot(html, authenticated)
    const body = Buffer.from(html)
    if (acceptsGzip && body.length > 1024) {
      const compressed = gzipSync(body, { level: 9 })
      res.writeHead(200, { ...headers, 'content-encoding': 'gzip', vary: 'accept-encoding', 'content-length': compressed.length })
      res.end(compressed)
      return
    }
    headers['content-length'] = body.length
    res.writeHead(200, headers).end(body)
    return
  }
  const compressible = ['.js', '.css', '.svg', '.json', '.txt', '.map'].includes(ext)
  if (acceptsGzip && compressible && info.size > 1024) {
    const cacheKey = filePath + ':' + info.mtimeMs + ':' + info.size
    let compressed = gzipCache.get(cacheKey)
    if (!compressed) {
      compressed = gzipSync(readFileSync(filePath), { level: 9 })
      gzipCache.set(cacheKey, compressed)
      if (gzipCache.size > 80) gzipCache.delete(gzipCache.keys().next().value)
    }
    res.writeHead(200, { ...headers, 'content-encoding': 'gzip', vary: 'accept-encoding', 'content-length': compressed.length })
    res.end(compressed)
    return
  }
  headers['content-length'] = info.size
  res.writeHead(200, headers)
  createReadStream(filePath).pipe(res)
}

const proxyApi = (req, res, pathname) => {
  const apiKey = getApiKey()
  if (!apiKey) {
    sendJson(res, 503, { error: { message: '服务器还没有配置共享 API Key，请让管理员在 /admin 设置。' } })
    return
  }
  const upstreamPath = pathname.replace(/^\/api\/deepseek/, '') || '/'
  const baseUrl = getApiBaseUrl().replace(/\/+$/, '')
  // 直接用字符串拼接，避免 new URL('/x', 'https://h/v1') 丢掉 base 的路径前缀
  let target
  try {
    target = new URL(baseUrl + upstreamPath)
  } catch {
    sendJson(res, 500, { error: { message: 'API 地址配置无效：' + baseUrl } })
    return
  }
  const isHttps = target.protocol === 'https:'
  const sendUpstream = isHttps ? httpsRequest : httpRequest
  const headers = {}
  for (const [key, value] of Object.entries(req.headers)) {
    if (['host', 'cookie', 'authorization', 'x-api-key', 'connection', 'keep-alive', 'proxy-authorization', 'proxy-connection', 'te', 'trailer', 'transfer-encoding', 'upgrade', 'content-length'].includes(key)) continue
    headers[key] = value
  }
  headers.host = target.host
  headers.authorization = 'Bearer ' + apiKey
  headers['x-api-key'] = apiKey
  if (headers.origin) delete headers.origin

  const options = {
    protocol: target.protocol,
    hostname: target.hostname,
    port: target.port || (isHttps ? 443 : 80),
    path: target.pathname + target.search,
    method: req.method,
    headers,
  }

  const onResponse = (upstreamRes) => {
    const responseHeaders = { ...upstreamRes.headers }
    delete responseHeaders['transfer-encoding']
    delete responseHeaders.connection
    responseHeaders['x-accel-buffering'] = 'no'
    res.writeHead(upstreamRes.statusCode || 502, responseHeaders)
    upstreamRes.pipe(res)
    upstreamRes.on('error', () => res.destroy())
  }

  const onError = (error) => {
    if (!res.headersSent) {
      sendJson(res, 502, { error: { message: '连接上游 API 失败（' + target.host + '）：' + error.message } })
    } else {
      res.destroy()
    }
  }

  const modelOverride = getApiModel()
  const isJsonPost =
    req.method === 'POST' &&
    String(req.headers['content-type'] || '').includes('application/json')

  // 配置了模型名时，改写请求体里的 model 字段（便于对接非 DeepSeek 官方端点）
  if (modelOverride && isJsonPost) {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      chunks.push(chunk)
      size += chunk.length
      if (size > MAX_JSON_BODY) req.destroy()
    })
    req.on('end', () => {
      let body = Buffer.concat(chunks).toString('utf8')
      try {
        const parsed = JSON.parse(body)
        parsed.model = modelOverride
        body = JSON.stringify(parsed)
      } catch {
        // 非 JSON 就原样转发
      }
      const payload = Buffer.from(body, 'utf8')
      headers['content-length'] = payload.length
      splitBufferSafely(payload)
    })
    req.on('aborted', () => {})
    return
  }

  const upstream = sendUpstream(options, onResponse)
  upstream.on('error', onError)
  req.pipe(upstream)
  req.on('aborted', () => upstream.destroy())
  res.on('close', () => {
    if (!res.writableEnded) upstream.destroy()
  })

  function splitBufferSafely(payload) {
    const up = sendUpstream(options, onResponse)
    up.on('error', onError)
    up.end(payload)
    res.on('close', () => {
      if (!res.writableEnded) up.destroy()
    })
  }
}

const adminOverview = (session) => ({
  devices: listDevices(session.id),
  stats: stats(),
  apiKeySet: Boolean(getApiKey()),
  apiBaseUrl: getApiBaseUrl(),
  apiModel: getApiModel(),
})

const handler = async (req, res) => {
  const url = new URL(req.url, 'http://localhost')
  const pathname = decodeURIComponent(url.pathname)
  const session = readSession(req)
  const ip = clientIp(req)

  try {
    // ---- 公共 ----
    if (pathname === '/healthz') {
      sendJson(res, 200, { ok: true, name: 'deepseek-local-chat' })
      return
    }
    if (pathname === '/api/login' && req.method === 'POST') {
      if (!sameOrigin(req)) {
        sendJson(res, 403, { error: '非法来源' })
        return
      }
      if (!checkLoginLimit(ip)) {
        sendJson(res, 429, { error: '尝试次数过多，请 5 分钟后再试' })
        return
      }
      const body = await readJson(req)
      const password = typeof body.password === 'string' ? body.password : ''
      if (!verifyPassword(password, getConfig().passwordHash)) {
        noteLoginFailure(ip)
        sendJson(res, 401, { error: '密码错误' })
        return
      }
      clearLoginFailures(ip)
      const created = createSession(req.headers['user-agent'] || '', ip)
      res.setHeader('set-cookie', sessionCookie(created.id, isSecure(req)))
      sendJson(res, 200, { ok: true })
      return
    }
    // 登录页的品牌资源，无需认证
    if (pathname.startsWith('/brand/') && req.method === 'GET') {
      await serveFile(req, res, pathname)
      return
    }
    // ---- 尚未设置管理员密码：只提供首次设置界面 ----
    if (isSetupRequired()) {
      if (pathname === '/api/setup' && req.method === 'POST') {
        if (!sameOrigin(req)) {
          sendJson(res, 403, { error: '非法来源' })
          return
        }
        const body = await readJson(req)
        const password = typeof body.password === 'string' ? body.password : ''
        if (password.length < 8) {
          sendJson(res, 400, { error: '密码至少 8 位' })
          return
        }
        setPassword(password)
        const created = createSession(req.headers['user-agent'] || '', ip)
        res.setHeader('set-cookie', sessionCookie(created.id, isSecure(req)))
        sendJson(res, 200, { ok: true })
        return
      }
      if (pathname.startsWith('/api/')) {
        sendJson(res, 428, { error: '尚未完成初始化' })
        return
      }
      if (req.method === 'GET' || req.method === 'HEAD') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
        res.end(setupPage())
        return
      }
    }
    // 登录界面已改为聊天页内的弹窗，旧地址直接回首页
    if (pathname === '/login') {
      res.writeHead(302, { location: '/' }).end()
      return
    }

    // ---- 数据接口与后台需要登录；页面和静态资源放行，由前端弹窗提示登录 ----
    if (!session) {
      if (pathname.startsWith('/api/')) {
        sendJson(res, 401, { error: '未登录' })
        return
      }
      if (pathname === '/admin') {
        res.writeHead(302, { location: '/' }).end()
        return
      }
    }

    if (req.method === 'POST' && !sameOrigin(req)) {
      sendJson(res, 403, { error: '非法来源' })
      return
    }

    if (pathname === '/api/logout' && req.method === 'POST') {
      revokeSession(session.id)
      res.setHeader('set-cookie', clearCookie())
      sendJson(res, 200, { ok: true })
      return
    }
    if (pathname === '/api/me') {
      sendJson(res, 200, {
        device: session.device,
        createdAt: session.createdAt,
        expiresAt: session.expiresAt,
        apiKeySet: Boolean(getApiKey()),
        shared: stats(),
      })
      return
    }

    // ---- 管理后台 ----
    if (pathname === '/admin') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...securityHeaders })
      res.end(adminPage())
      return
    }
    if (pathname === '/api/admin/overview' && req.method === 'GET') {
      sendJson(res, 200, adminOverview(session))
      return
    }
    if (pathname === '/api/admin/devices' && req.method === 'DELETE') {
      sendJson(res, 200, { count: revokeAll(session.id) })
      return
    }
    const deviceMatch = pathname.match(/^\/api\/admin\/devices\/([^/]+)$/)
    if (deviceMatch && req.method === 'DELETE') {
      const target = deviceMatch[1]
      // 允许踢出自己：清掉当前 cookie，前端刷新后回到登录弹窗
      if (target === session.id) res.setHeader('set-cookie', clearCookie())
      sendJson(res, 200, { ok: revokeSession(target), current: target === session.id })
      return
    }
    if (pathname === '/api/admin/api-key' && req.method === 'POST') {
      const body = await readJson(req)
      const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : ''
      if (apiKey && !/^[\x21-\x7e]{8,512}$/.test(apiKey)) {
        sendJson(res, 400, { error: 'API Key 格式不正确' })
        return
      }
      setApiKey(apiKey)
      sendJson(res, 200, { ok: true, apiKeySet: Boolean(apiKey) })
      return
    }
    if (pathname === '/api/admin/api-config' && req.method === 'POST') {
      const body = await readJson(req)
      const baseUrl = typeof body.baseUrl === 'string' ? body.baseUrl.trim() : ''
      const model = typeof body.model === 'string' ? body.model.trim() : ''
      if (baseUrl) {
        let parsed
        try {
          parsed = new URL(baseUrl)
        } catch {
          sendJson(res, 400, { error: 'API 地址格式不正确' })
          return
        }
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          sendJson(res, 400, { error: 'API 地址必须是 http(s) 链接' })
          return
        }
      }
      setApiBaseUrl(baseUrl)
      setApiModel(model)
      sendJson(res, 200, { ok: true, apiBaseUrl: getApiBaseUrl(), apiModel: getApiModel() })
      return
    }
    if (pathname === '/api/admin/password' && req.method === 'POST') {
      const body = await readJson(req)
      const oldPassword = typeof body.oldPassword === 'string' ? body.oldPassword : ''
      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : ''
      if (!verifyPassword(oldPassword, getConfig().passwordHash)) {
        sendJson(res, 401, { error: '当前密码错误' })
        return
      }
      if (newPassword.length < 8) {
        sendJson(res, 400, { error: '新密码至少 8 位' })
        return
      }
      setPassword(newPassword)
      sendJson(res, 200, { ok: true })
      return
    }
    if (pathname === '/api/admin/clear' && req.method === 'POST') {
      clearAll('admin')
      clearFiles()
      sendJson(res, 200, { ok: true })
      return
    }

    // ---- 共享聊天同步 ----
    if (pathname === '/api/sync/snapshot' && req.method === 'GET') {
      sendJson(
        res,
        200,
        snapshot(
          Number(url.searchParams.get('since')) || 0,
          Number(url.searchParams.get('offset')) || 0,
          Number(url.searchParams.get('limit')) || 0
        )
      )
      return
    }
    if (pathname === '/api/sync/summaries' && req.method === 'GET') {
      sendJson(res, 200, summaries())
      return
    }
    const oneSession = pathname.match(/^\/api\/sync\/session\/([^/]+)$/)
    if (oneSession && req.method === 'GET') {
      const session = getSession(decodeURIComponent(oneSession[1]))
      if (!session) {
        sendJson(res, 404, { error: '会话不存在' })
        return
      }
      sendJson(res, 200, { session })
      return
    }
    if (pathname === '/api/sync/session' && req.method === 'POST') {
      const body = await readJson(req)
      sendJson(res, 200, upsertSession(body.session, body.clientId))
      return
    }
    if (pathname === '/api/sync/session/delete' && req.method === 'POST') {
      const body = await readJson(req)
      if (typeof body.id !== 'string' || !body.id) {
        sendJson(res, 400, { error: '缺少会话 ID' })
        return
      }
      removeSession(body.id, body.clientId)
      sendJson(res, 200, { ok: true })
      return
    }
    if (pathname === '/api/sync/clear' && req.method === 'POST') {
      const body = await readJson(req)
      clearAll(body.clientId)
      clearFiles()
      sendJson(res, 200, { ok: true })
      return
    }
    if (pathname === '/api/sync/file' && req.method === 'POST') {
      const id = url.searchParams.get('id') || ''
      if (!validFileId(id)) {
        sendJson(res, 400, { error: '附件 ID 不正确' })
        return
      }
      const target = path.join(FILES_DIR, fileKey(id))
      const tmp = target + '.tmp-' + process.pid
      const out = createWriteStream(tmp)
      let size = 0
      let aborted = false
      req.on('data', (chunk) => {
        size += chunk.length
        if (size > MAX_FILE_BYTES) {
          aborted = true
          req.destroy()
          out.destroy()
          rmSync(tmp, { force: true })
        }
      })
      req.pipe(out)
      out.on('finish', () => {
        if (aborted) return
        renameSync(tmp, target)
        sendJson(res, 200, { ok: true, size })
      })
      out.on('error', () => {
        if (!res.headersSent) sendJson(res, 500, { error: '附件保存失败' })
      })
      return
    }
    const fileMatch = pathname.match(/^\/api\/sync\/file\/([^/]+)$/)
    if (fileMatch && req.method === 'GET') {
      const id = fileMatch[1]
      if (!validFileId(id)) {
        sendJson(res, 400, { error: '附件 ID 不正确' })
        return
      }
      const filePath = path.join(FILES_DIR, fileKey(id))
      const info = await stat(filePath).catch(() => null)
      if (!info?.isFile()) {
        sendJson(res, 404, { error: '附件不存在' })
        return
      }
      res.writeHead(200, {
        'content-type': 'application/octet-stream',
        'content-length': info.size,
        'cache-control': 'private, max-age=31536000, immutable',
        ...securityHeaders,
      })
      createReadStream(filePath).pipe(res)
      return
    }
    if (pathname === '/api/sync/events' && req.method === 'GET') {
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        connection: 'keep-alive',
        'x-accel-buffering': 'no',
        ...securityHeaders,
      })
      res.write('retry: 3000\n\n')
      sseClients.add(res)
      req.on('close', () => sseClients.delete(res))
      return
    }

    // ---- DeepSeek 反向代理 ----
    if (pathname.startsWith('/api/deepseek/')) {
      proxyApi(req, res, pathname)
      return
    }

    // ---- 静态前端 ----
    if (req.method === 'GET' || req.method === 'HEAD') {
      await serveFile(req, res, pathname, Boolean(session))
      return
    }
    sendJson(res, 404, { error: 'Not found' })
  } catch (error) {
    if (error?.status) {
      sendJson(res, error.status, { error: error.message })
      return
    }
    console.error('[server]', error)
    if (!res.headersSent) sendJson(res, 500, { error: '服务器内部错误' })
    else res.destroy()
  }
}

const targets = HOST
  ? [{ host: HOST, ipv6Only: false }]
  : [
      { host: '0.0.0.0', ipv6Only: false },
      { host: '::', ipv6Only: true },
    ]

let listening = 0
let failed = 0
for (const target of targets) {
  const server = createServer(handler)
  server.requestTimeout = 0
  server.headersTimeout = 60_000
  server.on('error', (error) => {
    failed += 1
    console.error('deepseek-local-chat: 绑定 ' + target.host + ':' + PORT + ' 失败: ' + (error.code || error.message))
    if (failed === targets.length) process.exit(1)
  })
  server.on('listening', () => {
    listening += 1
    console.log('deepseek-local-chat 监听 ' + target.host + ':' + PORT + '  (root: ' + ROOT + ')')
  })
  server.listen({ port: PORT, host: target.host, ipv6Only: target.ipv6Only })
}

console.log('数据目录: ' + DATA_DIR)
const initial = getInitialPassword()
if (isSetupRequired()) {
  console.log('='.repeat(56))
  console.log('首次启动：请用浏览器打开并设置管理员密码')
  console.log('='.repeat(56))
} else if (initial) {
  console.log('='.repeat(56))
  console.log('初始管理员密码: ' + initial)
  console.log('已保存到 ' + path.join(DATA_DIR, 'initial-password.txt'))
  console.log('='.repeat(56))
} else {
  console.log('管理员密码: 已配置（可在 /admin 修改）')
}
console.log('API Key: ' + (getApiKey() ? '已配置' : '未配置（登录后到 /admin 设置）'))
console.log('上游 API: ' + getApiBaseUrl() + (getApiModel() ? '  模型覆盖: ' + getApiModel() : ''))
