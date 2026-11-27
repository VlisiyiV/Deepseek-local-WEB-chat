import { createRoot } from 'react-dom/client'
import { App } from './app/App.js'
import { setupTheme } from './app/theme.js'
import { ensureAccentStyles, findAccent } from './theme/accents.js'
import { ensureKatex } from './services/markdown/katex.js'
import './app/theme.css'
import './app/global.css'

ensureKatex()
setupTheme()

// 首帧就带上主题标记并注入 CSS 变量，避免先闪一下默认蓝色
let savedAccent = ''
try {
  savedAccent = localStorage.getItem('chat-demo:accent') || ''
} catch {
  // 隐私模式下读不到，使用默认主题
}
document.documentElement.dataset.accent = findAccent(savedAccent).id
ensureAccentStyles()

createRoot(document.getElementById('root') as HTMLElement).render(<App />)
