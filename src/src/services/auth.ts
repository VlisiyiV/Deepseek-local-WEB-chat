import { create } from 'zustand'

/**
 * 登录态。
 *
 * 服务端会在 index.html 里注入 window.__DLC_AUTH__：未登录也返回聊天页，
 * 只是所有数据接口都会 401，由前端弹出登录框。
 */
const initialAuthenticated = (): boolean => {
  try {
    return Boolean((window as unknown as { __DLC_AUTH__?: boolean }).__DLC_AUTH__)
  } catch {
    return false
  }
}

type AuthState = {
  authenticated: boolean
  loginOpen: boolean
}

export const useAuth = create<AuthState>(() => {
  const authenticated = initialAuthenticated()
  return { authenticated, loginOpen: !authenticated }
})

export const isAuthenticated = () => useAuth.getState().authenticated

export const openLogin = () => useAuth.setState({ loginOpen: true })

export const closeLogin = () => useAuth.setState({ loginOpen: false })
