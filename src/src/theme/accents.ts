import logoBlue from '../assets/logo-blue.svg'
import logoPink from '../assets/logo-pink.svg'

/**
 * 主题色配置。
 *
 * 新增一套主题只需要在 ACCENTS 里加一条：
 * - id / label / primary / logo 必填；
 * - scale 可选，不填时由系统按 primary 自动生成 50~900 的深浅变体；
 * - light/dark 里的 text、active 可选，用于精确控制侧栏选中项文字/底色。
 *
 * 系统会自动把色阶分配给 --dsw-static-blue-*，所有引用这些变量的组件
 * （按钮、链接、气泡、Toast、侧栏高亮等）都会跟着变，不需要改 CSS。
 */

export type AccentScale = '50' | '100' | '200' | '300' | '400' | '450' | '500' | '600' | '800' | '900'

export type AccentConfig = {
  id: string
  label: { zh: string; en: string }
  primary: string
  logo: string
  scale?: Partial<Record<AccentScale, string>>
  light?: { text?: string }
  dark?: { text?: string; active?: string }
}

export const ACCENTS: AccentConfig[] = [
  {
    id: 'blue',
    label: { zh: '鲸鱼蓝', en: 'Whale Blue' },
    primary: '#5686fe',
    logo: logoBlue,
    scale: {
      '50': '#edf3fe',
      '100': '#e4edfd',
      '200': '#d3e2ff',
      '300': '#b7c8fe',
      '400': '#679efe',
      '450': '#5686fe',
      '500': '#3964fe',
      '600': '#4868b2',
      '800': '#34415b',
      '900': '#283142',
    },
    light: { text: '#3964fe' },
    dark: { text: '#679efe', active: '#283142' },
  },
  {
    id: 'pink',
    label: { zh: '猫娘粉', en: 'Neko Pink' },
    primary: '#ff80a4',
    logo: logoPink,
    scale: {
      '50': '#fff5f8',
      '100': '#ffe9ef',
      '200': '#ffd6e1',
      '300': '#ffb8cb',
      '400': '#ff9dba',
      '450': '#ff80a4',
      '500': '#ff6690',
      '600': '#d94f76',
      '800': '#8f3550',
      '900': '#5c2436',
    },
    light: { text: '#d94f76' },
    dark: { text: '#ff9dba', active: '#5c2436' },
  },
]

export const DEFAULT_ACCENT = ACCENTS[0].id

export const findAccent = (id: string | null | undefined): AccentConfig =>
  ACCENTS.find((accent) => accent.id === id) ?? ACCENTS[0]

const parseHex = (hex: string): [number, number, number] => {
  const value = hex.replace('#', '')
  const full = value.length === 3 ? value.split('').map((c) => c + c).join('') : value
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ]
}

const toHex = (rgb: number[]) =>
  '#' +
  rgb
    .map((value) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0'))
    .join('')

/** 把 hex 向 target 混合 amount（0~1） */
const mix = (hex: string, target: string, amount: number) => {
  const a = parseHex(hex)
  const b = parseHex(target)
  return toHex(a.map((value, index) => value + (b[index] - value) * amount))
}

const rgba = (hex: string, alpha: number) => {
  const [r, g, b] = parseHex(hex)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/** 没手写色阶时，按主色自动生成整套深浅变体 */
const buildScale = (accent: AccentConfig): Record<AccentScale, string> => {
  const primary = accent.primary
  const generated: Record<AccentScale, string> = {
    '50': mix(primary, '#ffffff', 0.94),
    '100': mix(primary, '#ffffff', 0.88),
    '200': mix(primary, '#ffffff', 0.75),
    '300': mix(primary, '#ffffff', 0.55),
    '400': mix(primary, '#ffffff', 0.28),
    '450': primary,
    '500': mix(primary, '#000000', 0.12),
    '600': mix(primary, '#000000', 0.38),
    '800': mix(primary, '#000000', 0.66),
    '900': mix(primary, '#000000', 0.8),
  }
  return { ...generated, ...(accent.scale || {}) }
}

const lightVars = (accent: AccentConfig) => {
  const scale = buildScale(accent)
  const text = accent.light?.text ?? scale['600']
  return [
    `--dsw-static-blue-50:${scale['50']}`,
    `--dsw-static-blue-100:${scale['100']}`,
    `--dsw-static-blue-200:${scale['200']}`,
    `--dsw-static-blue-300:${scale['300']}`,
    `--dsw-static-blue-400:${scale['400']}`,
    `--dsw-static-blue-450:${scale['450']}`,
    `--dsw-static-blue-500:${scale['500']}`,
    `--dsw-static-blue-600:${scale['600']}`,
    `--dsw-static-blue-800:${scale['800']}`,
    `--dsw-static-blue-900:${scale['900']}`,
    `--dsw-alias-brand-primary:${accent.primary}`,
    `--dsw-alias-brand-text:${text}`,
    `--dsw-alias-brand-primary-invert:${text}`,
    `--dsw-specific-bubble:${scale['50']}`,
    `--dsw-alias-interactive-bg-active:${rgba(accent.primary, 0.12)}`,
    `--dsw-alias-interactive-bg-hover:${rgba(accent.primary, 0.08)}`,
    `--dsw-alias-interactive-bg-hover-accent:${rgba(accent.primary, 0.16)}`,
  ].join(';')
}

const darkVars = (accent: AccentConfig) => {
  const scale = buildScale(accent)
  const text = accent.dark?.text ?? scale['400']
  const active = accent.dark?.active ?? scale['900']
  return [
    `--dsw-alias-brand-text:${text}`,
    `--dsw-alias-brand-primary-invert:${text}`,
    `--dsw-specific-bubble:${mix(accent.primary, '#0f1115', 0.86)}`,
    `--dsw-specific-sidebar-nav-item-active-accent:${active}`,
    `--dsw-alias-interactive-bg-active:${rgba(accent.primary, 0.18)}`,
    `--dsw-alias-interactive-bg-hover:${rgba(accent.primary, 0.1)}`,
    `--dsw-alias-interactive-bg-hover-accent:${rgba(accent.primary, 0.24)}`,
  ].join(';')
}

export const accentThemeCss = () =>
  ACCENTS.map((accent) =>
    [
      `html[data-accent='${accent.id}'] body{${lightVars(accent)}}`,
      `html[data-accent='${accent.id}'] body[data-ds-dark-theme]{${darkVars(accent)}}`,
    ].join('\n')
  ).join('\n')

let injected = false

/** 把所有主题配置注入为 CSS 变量；新增主题无需再手写样式 */
export const ensureAccentStyles = () => {
  if (injected || typeof document === 'undefined') return
  injected = true
  const style = document.createElement('style')
  style.id = 'accent-theme-vars'
  style.textContent = accentThemeCss()
  document.head.appendChild(style)
}
