import { useState, type FormEvent } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { closeLogin, useAuth } from '../../services/auth.js'
import { Button } from '../base/Button.js'
import { Modal } from '../base/Modal.js'
import styles from './LoginModal.module.css'

/** 未登录时盖在聊天页上的登录弹窗；关闭后仍可浏览界面与通用设置 */
export const LoginModal = () => {
  const open = useAuth((state) => state.loginOpen)
  return open ? <LoginContent /> : null
}

const LoginContent = () => {
  const t = useTranslate()
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    // 不用浏览器原生校验，保持和接口错误同一套提示样式
    if (!password) {
      setError(t('loginEmptyPassword'))
      return
    }
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ password }),
      })
      const body = (await response.json().catch(() => ({}))) as { error?: unknown }
      if (!response.ok) {
        setError(typeof body.error === 'string' ? body.error : t('loginFailed'))
        return
      }
      // 重新加载以带上登录态并拉取共享记录
      location.reload()
    } catch {
      setError(t('loginFailed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title={t('loginTitle')}
      closable
      maskClosable={false}
      className={styles.dialog}
      mainClassName={styles.main}
      onClose={closeLogin}
    >
      <form onSubmit={submit} noValidate>
        <p className={styles.hint}>{t('loginSubtitle')}</p>
        <input
          className={styles.input}
          type="password"
          value={password}
          placeholder={t('loginPassword')}
          autoComplete="current-password"
          autoFocus
          aria-label={t('loginPassword')}
          aria-invalid={Boolean(error)}
          onChange={(event) => {
            setPassword(event.target.value)
            if (error) setError('')
          }}
        />
        <p className={styles.error} role="alert">
          {error}
        </p>
        <Button type="submit" variant="primary" size="l" block disabled={busy}>
          {t('loginSubmit')}
        </Button>
      </form>
    </Modal>
  )
}
