import clsx from 'clsx'
import { useEffect, useState } from 'react'
import { openLogin } from '../../services/auth.js'
import { Button } from '../base/Button.js'
import { IconArrowLeft16, IconLogout16 } from '../base/icons.js'
import { IconButton } from '../base/IconButton.js'
import styles from './AdminPanel.module.css'
import settingsStyles from './Settings.module.css'

type Device = {
  id: string
  device: string
  ua: string
  ip: string
  createdAt: number
  lastSeenAt: number
  expiresAt: number
  current: boolean
}

type Overview = {
  devices: Device[]
  stats: { sessions: number; messages: number; version: number; updatedAt: number; bytes: number }
  apiKeySet: boolean
}

const request = async (url: string, options?: RequestInit) => {
  const response = await fetch(url, options)
  const body = await response.json().catch(() => ({}))
  if (response.status === 401) {
    openLogin()
    throw new Error('未登录')
  }
  if (!response.ok) throw new Error(body.error || '请求失败')
  return body as Record<string, unknown>
}

const fmt = (ms: number) => new Date(ms).toLocaleString('zh-CN', { hour12: false })

/** 设置页里的「账号管理」：设备二级页面 + 管理员密码，尺寸与设置其它分组一致。 */
export const AdminPanel = () => {
  const [view, setView] = useState<'main' | 'devices'>('main')
  const [data, setData] = useState<Overview | null>(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [oldPassword, setOldPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [busy, setBusy] = useState(false)

  const load = async () => {
    try {
      const result = (await request('/api/admin/overview')) as unknown as Overview
      setData(result)
      setError('')
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : String(problem))
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const run = async (task: () => Promise<void>, done: string) => {
    setBusy(true)
    setNotice('')
    setError('')
    try {
      await task()
      setNotice(done)
      await load()
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : String(problem))
    } finally {
      setBusy(false)
    }
  }

  const kick = (id: string) =>
    run(async () => {
      const result = await request('/api/admin/devices/' + encodeURIComponent(id), {
        method: 'DELETE',
      })
      // 踢出自己会清掉 cookie，刷新后回到登录弹窗
      if (result.current) location.reload()
    }, '已退出该设备')

  const kickOthers = () =>
    run(async () => {
      const result = await request('/api/admin/devices', { method: 'DELETE' })
      setNotice('已退出 ' + String(result.count ?? 0) + ' 台设备')
    }, '')

  const savePassword = () =>
    run(async () => {
      await request('/api/admin/password', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ oldPassword, newPassword }),
      })
      setOldPassword('')
      setNewPassword('')
    }, '管理员密码已修改')

  const devices = data?.devices ?? []
  const messages = (
    <div className={styles.messages}>
      {notice ? <div className={styles.success}>{notice}</div> : null}
      {error ? <div className={settingsStyles.error}>{error}</div> : null}
    </div>
  )

  if (view === 'devices') {
    return (
      <div className={styles.devices}>
        <div className={styles.deviceHeader}>
          <IconButton
            icon={<IconArrowLeft16 />}
            size="m"
            tone="primary"
            tooltip="返回"
            onClick={() => setView('main')}
          />
          <div className={styles.deviceTitle}>登录设备管理</div>
        </div>
        <div className={styles.deviceHint}>
          共 {devices.length} 台设备，退出后该设备需要重新登录。
        </div>
        <div className={styles.deviceList}>
          {devices.map((device) => {
            const [name, os] = device.device.split(' · ')
            return (
              <div key={device.id} className={styles.deviceRow}>
                <div className={styles.deviceIdentity}>
                  <div className={styles.deviceNameRow}>
                    <span className={styles.deviceName}>{name}</span>
                    {device.current ? <span className={styles.deviceTag}>当前设备</span> : null}
                  </div>
                  {os ? <div className={styles.deviceMeta}>{os}</div> : null}
                  <div className={styles.deviceMeta}>登录时间：{fmt(device.createdAt)}</div>
                  <div className={styles.deviceMeta}>最后活跃：{fmt(device.lastSeenAt)}</div>
                </div>
                <IconButton
                  icon={<IconLogout16 />}
                  size="m"
                  tone="primary"
                  tooltip={device.current ? '退出登录（当前设备）' : '退出登录'}
                  disabled={busy}
                  onClick={() => void kick(device.id)}
                />
              </div>
            )
          })}
        </div>
        {devices.length > 1 ? (
          <div className={styles.deviceActions}>
            <Button variant="outlined" size="m" disabled={busy} onClick={() => void kickOthers()}>
              退出其他所有设备
            </Button>
          </div>
        ) : null}
        {messages}
      </div>
    )
  }

  return (
    <div className={styles.panel}>
      <div className={clsx(settingsStyles.cell, settingsStyles.row)}>
        <div className={settingsStyles.text}>
          <div className={settingsStyles.label}>登录设备管理</div>
          <div className={settingsStyles.description}>
            共 {data?.devices.length ?? '-'} 台设备 · 共享会话 {data?.stats.sessions ?? '-'} 个 · 消息{' '}
            {data?.stats.messages ?? '-'} 条
          </div>
        </div>
        <Button variant="outlined" size="m" onClick={() => setView('devices')}>
          管理
        </Button>
      </div>

      <div className={settingsStyles.cell}>
        <div className={settingsStyles.label}>管理员密码</div>
        <div className={settingsStyles.description}>
          修改后已登录设备不会自动退出，可在登录设备管理中退出。
        </div>
        <div className={styles.passwordRow}>
          <label className={styles.field}>
            <input
              type="password"
              autoComplete="current-password"
              placeholder="当前密码"
              aria-label="当前密码"
              value={oldPassword}
              onChange={(event) => setOldPassword(event.target.value)}
            />
          </label>
          <label className={styles.field}>
            <input
              type="password"
              autoComplete="new-password"
              placeholder="新密码（至少 8 位）"
              aria-label="新密码"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
            />
          </label>
          <Button
            variant="primary"
            size="m"
            disabled={busy || !oldPassword || newPassword.length < 8}
            onClick={() => void savePassword()}
          >
            修改
          </Button>
        </div>
      </div>

      {messages}
    </div>
  )
}
