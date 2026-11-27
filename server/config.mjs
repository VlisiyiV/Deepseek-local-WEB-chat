import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const here = path.dirname(fileURLToPath(import.meta.url))
export const DATA_DIR =
  process.env.DLC_DATA_DIR || process.env.STATE_DIRECTORY || path.join(here, '..', 'data')
export const CONFIG_FILE = path.join(DATA_DIR, 'config.json')
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 }

mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 })

const atomicWrite = (file, data, mode = 0o600) => {
  const tmp = file + '.tmp-' + process.pid
  writeFileSync(tmp, data, { mode })
  renameSync(tmp, file)
  try {
    chmodSync(file, mode)
  } catch {}
}

export const hashPassword = (password) => {
  const salt = randomBytes(16)
  const hash = scryptSync(password, salt, SCRYPT.keylen, SCRYPT)
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('hex'), hash.toString('hex')].join('$')
}

export const verifyPassword = (password, stored) => {
  try {
    const [kind, N, r, p, salt, hash] = String(stored).split('$')
    if (kind !== 'scrypt') return false
    const expected = Buffer.from(hash, 'hex')
    const actual = scryptSync(password, Buffer.from(salt, 'hex'), expected.length, {
      N: Number(N),
      r: Number(r),
      p: Number(p),
    })
    return expected.length === actual.length && timingSafeEqual(expected, actual)
  } catch {
    return false
  }
}

/** 避免 0/O/1/I/l 之类易混字符，方便口述和手输 */
const PASSWORD_ALPHABET = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#%^*-_=+'

export const generatePassword = (length = 16) => {
  const bytes = randomBytes(length * 2)
  let out = ''
  for (let i = 0; out.length < length && i < bytes.length; i++) {
    if (bytes[i] < 256 - (256 % PASSWORD_ALPHABET.length)) {
      out += PASSWORD_ALPHABET[bytes[i] % PASSWORD_ALPHABET.length]
    }
  }
  while (out.length < length) out += PASSWORD_ALPHABET[randomBytes(1)[0] % PASSWORD_ALPHABET.length]
  return out
}

let config = null
let initialPassword = null

export const loadConfig = () => {
  if (config) return config
  if (existsSync(CONFIG_FILE)) {
    config = JSON.parse(readFileSync(CONFIG_FILE, 'utf8'))
    if (!config.secret) {
      config.secret = randomBytes(32).toString('hex')
      saveConfig()
    }
    return config
  }
  initialPassword = process.env.DLC_INITIAL_PASSWORD || generatePassword(16)
  config = {
    passwordHash: hashPassword(initialPassword),
    secret: randomBytes(32).toString('hex'),
    apiKey: '',
    createdAt: Date.now(),
  }
  saveConfig()
  atomicWrite(path.join(DATA_DIR, 'initial-password.txt'), initialPassword + '\n')
  return config
}

export const saveConfig = () => {
  if (!config) return
  atomicWrite(CONFIG_FILE, JSON.stringify(config, null, 2))
}

export const getConfig = () => loadConfig()

export const getInitialPassword = () => initialPassword

export const setPassword = (password) => {
  config.passwordHash = hashPassword(password)
  saveConfig()
}

export const setApiKey = (apiKey) => {
  config.apiKey = String(apiKey || '').trim()
  saveConfig()
}

export const getApiKey = () => loadConfig().apiKey

export const getSecret = () => loadConfig().secret

export const atomicWriteFile = atomicWrite
