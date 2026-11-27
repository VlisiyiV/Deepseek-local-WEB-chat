import { useEffect, useState } from 'react'
import { IconEditOutline16 } from '../base/icons.js'
import { useSettings } from '../../services/settings.js'
import { useIsMobile } from '../../app/viewport.js'
import { IconButton } from '../base/IconButton.js'
import { useApiKeyForm } from './useApiKeyForm.js'
import { useTranslate } from '../../i18n/index.js'
import styles from './Settings.module.css'

/** API Key 的编辑状态：输入框与移动端底部的「确定」按钮共用 */
export const useApiKeyEditor = () => {
  const apiKey = useSettings((state) => state.apiKey)
  const [editing, setEditing] = useState(false)
  const form = useApiKeyForm(() => setEditing(false))
  return { apiKey, editing, setEditing, form, showInput: !apiKey || editing }
}

type ApiKeyEditor = ReturnType<typeof useApiKeyEditor>

/**
 * 共享部署下的 API Key：读取/保存服务端 Key，明文不回传，只显示是否已配置。
 * 放在「数据管理」里原本 API Key 的位置。
 */
export const SharedApiKeyField = () => {
  const t = useTranslate()
  const [configured, setConfigured] = useState<boolean | null>(null)
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [baseUrl, setBaseUrl] = useState('https://api.deepseek.com')
  const [model, setModel] = useState('')
  const [savingConfig, setSavingConfig] = useState(false)
  const [configNotice, setConfigNotice] = useState('')
  const [configError, setConfigError] = useState('')

  useEffect(() => {
    let alive = true
    void fetch('/api/admin/overview')
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { apiKeySet?: boolean; apiBaseUrl?: string; apiModel?: string } | null) => {
        if (!alive) return
        setConfigured(Boolean(data?.apiKeySet))
        if (typeof data?.apiBaseUrl === 'string' && data.apiBaseUrl) setBaseUrl(data.apiBaseUrl)
        if (typeof data?.apiModel === 'string') setModel(data.apiModel)
      })
      .catch(() => {
        if (alive) setConfigured(false)
      })
    return () => {
      alive = false
    }
  }, [])

  const save = async () => {
    const apiKey = value.trim()
    if (!apiKey || busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const response = await fetch('/api/admin/api-key', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ apiKey }),
      })
      const body = (await response.json().catch(() => ({}))) as { error?: unknown }
      if (!response.ok) {
        throw new Error(typeof body.error === 'string' ? body.error : '保存失败')
      }
      setConfigured(true)
      setValue('')
      setEditing(false)
      setNotice('已保存')
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : String(problem))
    } finally {
      setBusy(false)
    }
  }

  const saveConfig = async () => {
    if (savingConfig) return
    setSavingConfig(true)
    setConfigError('')
    setConfigNotice('')
    try {
      const response = await fetch('/api/admin/api-config', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ baseUrl: baseUrl.trim(), model: model.trim() }),
      })
      const body = (await response.json().catch(() => ({}))) as { error?: unknown }
      if (!response.ok) {
        throw new Error(typeof body.error === 'string' ? body.error : '保存失败')
      }
      setConfigNotice('已保存')
    } catch (problem) {
      setConfigError(problem instanceof Error ? problem.message : String(problem))
    } finally {
      setSavingConfig(false)
    }
  }

  return (
    <div className={styles.cell}>
      <div className={styles.apiKey}>
        <div className={styles.label}>{t('apiKeyStart')}</div>
        {configured === null ? (
          <div className={styles.apiKeySaved}>
            <span className={styles.apiKeyMask}>读取中…</span>
          </div>
        ) : configured && !editing ? (
          <div className={styles.apiKeySaved}>
            <span className={styles.apiKeyMask}>由服务器统一管理</span>
            <IconButton
              tone="primary"
              icon={<IconEditOutline16 />}
              tooltip={t('apiKeyEdit')}
              onClick={() => {
                setEditing(true)
                setNotice('')
                setError('')
              }}
            />
          </div>
        ) : (
          <div className={styles.apiKeyInput}>
            <input
              type="password"
              placeholder={t('apiKeyPlaceholder')}
              autoComplete="off"
              spellCheck={false}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  void save()
                }
              }}
            />
            {value.trim() ? (
              <>
                <span className={styles.divider} />
                <button
                  type="button"
                  className={styles.confirm}
                  disabled={busy}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => void save()}
                >
                  {busy ? t('apiKeyVerifying') : t('confirm')}
                </button>
              </>
            ) : null}
          </div>
        )}
        <div
          style={{
            marginTop: 4,
            fontSize: 11,
            lineHeight: '16px',
            color: 'var(--dsw-alias-label-tertiary)',
          }}
        >
          所有登录用户共用这一个 Key，只保存在服务器，不会下发到浏览器。
        </div>
        {notice ? (
          <div style={{ marginTop: 4, fontSize: 12, color: '#0a8f5b' }}>{notice}</div>
        ) : null}
        {error ? <div className={styles.error}>{error}</div> : null}
        <div style={{ marginTop: 18, borderTop: '1px solid var(--dsw-alias-line-1)', paddingTop: 14 }}>
          <div className={styles.label}>{t('settingsApiBaseUrl')}</div>
          <div className={styles.apiKeyInput}>
            <input
              type="url"
              placeholder="https://api.deepseek.com"
              spellCheck={false}
              value={baseUrl}
              onChange={(event) => setBaseUrl(event.target.value)}
            />
          </div>
          <div className={styles.label} style={{ marginTop: 10 }}>{t('settingsApiModel')}</div>
          <div className={styles.apiKeyInput}>
            <input
              type="text"
              placeholder="deepseek-chat"
              spellCheck={false}
              value={model}
              onChange={(event) => setModel(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) void saveConfig()
              }}
            />
            <span className={styles.divider} />
            <button
              type="button"
              className={styles.confirm}
              disabled={savingConfig}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => void saveConfig()}
            >
              {savingConfig ? t('apiKeyVerifying') : t('settingsSave')}
            </button>
          </div>
          <div style={{ marginTop: 4, fontSize: 11, lineHeight: '16px', color: 'var(--dsw-alias-label-tertiary)' }}>
            {t('settingsApiHint')}
          </div>
          {configNotice ? (
            <div style={{ marginTop: 4, fontSize: 12, color: '#0a8f5b' }}>{configNotice}</div>
          ) : null}
          {configError ? <div className={styles.error}>{configError}</div> : null}
        </div>
      </div>
    </div>
  )
}

/** API Key：保存后只显示掩码，点编辑按钮才能重新输入 */
export const ApiKeyField = ({ editor }: { editor: ApiKeyEditor }) => {
  const t = useTranslate()
  const isMobile = useIsMobile()
  const { apiKey, editing, setEditing, form, showInput } = editor
  // 共享部署：真实 Key 只存在服务端，这里直接换成服务端 Key 的编辑入口
  const managed =
    typeof window !== 'undefined' &&
    Boolean((window as unknown as { __DLC_MANAGED__?: boolean }).__DLC_MANAGED__)
  if (managed) {
    return <SharedApiKeyField />
  }

  return (
    <div className={styles.cell}>
      <div className={styles.apiKey}>
        <div className={styles.label}>{t('apiKeyStart')}</div>
        {apiKey && !editing ? (
          <div className={styles.apiKeySaved}>
            <span className={styles.apiKeyMask}>
              {'*'.repeat(apiKey.length)}
            </span>
            <IconButton
              tone="primary"
              icon={<IconEditOutline16 />}
              tooltip={t('apiKeyEdit')}
              onClick={() => setEditing(true)}
            />
          </div>
        ) : (
          <div className={styles.apiKeyInput}>
            <input
              type="password"
              placeholder={t('apiKeyPlaceholder')}
              autoComplete="off"
              spellCheck={false}
              // 移动端打开设置时不弹键盘，点编辑后才聚焦
              autoFocus={!isMobile || editing}
              value={form.value}
              onChange={(event) => form.setValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  void form.submit()
                }
              }}
              onBlur={() => {
                // 修改时没输入就离开，回到已保存的状态
                if (apiKey && !form.value.trim()) {
                  setEditing(false)
                }
              }}
            />
            {!isMobile && form.value.trim() ? (
              <>
                <span className={styles.divider} />
                <button
                  type="button"
                  className={styles.confirm}
                  disabled={form.verifying}
                  // 保持输入框焦点
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => void form.submit()}
                >
                  {form.verifying ? t('apiKeyVerifying') : t('confirm')}
                </button>
              </>
            ) : null}
          </div>
        )}
        {showInput && form.error ? <div className={styles.error}>{form.error}</div> : null}
      </div>
    </div>
  )
}

/** 移动端：输入 API Key 时在选项下方显示整行「确定」 */
export const ApiKeyConfirm = ({ editor: { showInput, form } }: { editor: ApiKeyEditor }) => {
  const t = useTranslate()
  return showInput && form.value.trim() ? (
    <button
      type="button"
      className={styles.mobileConfirm}
      disabled={form.verifying}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => void form.submit()}
    >
      {form.verifying ? t('apiKeyVerifying') : t('confirm')}
    </button>
  ) : null
}
