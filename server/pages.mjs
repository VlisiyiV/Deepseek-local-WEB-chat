const baseCss = `
:root{color-scheme:light dark;--bg:#f7f7f8;--panel:#fff;--text:#1f2328;--muted:#6b7280;--line:#e5e7eb;--accent:#4d6bfe;--danger:#dc2626;--ok:#059669}
@media(prefers-color-scheme:dark){:root{--bg:#0f1115;--panel:#171a21;--text:#e6e8eb;--muted:#9aa3af;--line:#2a2f3a;--accent:#7c93ff}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;background:var(--bg);color:var(--text);font:15px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,"PingFang SC","Microsoft YaHei",sans-serif;display:flex;align-items:center;justify-content:center;padding:24px}
.card{width:100%;max-width:420px;background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:28px;box-shadow:0 10px 40px rgba(0,0,0,.06)}
h1{font-size:20px;margin:0 0 4px}h2{font-size:15px;margin:0 0 12px}p.sub{margin:0 0 22px;color:var(--muted);font-size:13px}
label{display:block;font-size:13px;color:var(--muted);margin:0 0 6px}
input{width:100%;padding:11px 13px;border:1px solid var(--line);border-radius:10px;background:transparent;color:var(--text);font-size:15px;outline:none}
input:focus{border-color:var(--accent);box-shadow:0 0 0 3px rgba(77,107,254,.15)}
button{cursor:pointer;border:0;border-radius:10px;padding:11px 16px;font-size:14px;font-weight:600;background:var(--accent);color:#fff}
button:disabled{opacity:.55;cursor:not-allowed}button.ghost{background:transparent;color:var(--text);border:1px solid var(--line)}button.danger{background:var(--danger)}
.row{display:flex;gap:10px;align-items:center}.row.end{justify-content:flex-end}.grow{flex:1}
.msg{margin:14px 0 0;font-size:13px;min-height:20px}.msg.err{color:var(--danger)}.msg.ok{color:var(--ok)}
.wide{max-width:980px;width:100%}
.top{display:flex;align-items:center;gap:14px;margin-bottom:18px;flex-wrap:wrap}
.panel{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:20px;margin-bottom:16px}
table{width:100%;border-collapse:collapse;font-size:13px}th,td{text-align:left;padding:10px 8px;border-bottom:1px solid var(--line);vertical-align:top}
th{color:var(--muted);font-weight:600;font-size:12px;white-space:nowrap}tr:last-child td{border-bottom:0}
.pill{display:inline-block;padding:2px 8px;border-radius:999px;background:rgba(5,150,105,.12);color:var(--ok);font-size:11px;font-weight:700}
.pill.off{background:rgba(107,114,128,.14);color:var(--muted)}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;word-break:break-all}
.muted{color:var(--muted)}.small{font-size:12px}
.stats{display:flex;gap:22px;flex-wrap:wrap}.stat b{display:block;font-size:22px}
hr.sep{border:0;border-top:1px solid var(--line);margin:18px 0}
@media(max-width:640px){.hide-sm{display:none}}
`

const sharedJs = `
const $ = (id) => document.getElementById(id)
const msg = (el, text, ok) => { el.textContent = text; el.className = 'msg ' + (ok ? 'ok' : 'err') }
const fmt = (ms) => ms ? new Date(ms).toLocaleString('zh-CN', { hour12: false }) : '-'
`

const loginCss = `
:root{--bg:#f9fafb;--text:#0f1115;--secondary:#61666b;--tertiary:#81858c;--line:rgba(0,0,0,.1);--input:#fff;--brand:#3964fe;--brand-hover:#2f56e0;--ring:rgba(57,100,254,.14);--error:#ec1313;--ok:#059669}
@media(prefers-color-scheme:dark){:root:not([data-theme='light']){--bg:#151517;--text:#f9fafb;--secondary:#cfd3d6;--tertiary:#adb2b8;--line:rgba(255,255,255,.12);--input:#2c2c2e;--brand:#5686fe;--brand-hover:#679efe;--ring:rgba(86,134,254,.2);--error:#ff6b6b;--ok:#4ed17e}}
:root[data-theme='dark']{--bg:#151517;--text:#f9fafb;--secondary:#cfd3d6;--tertiary:#adb2b8;--line:rgba(255,255,255,.12);--input:#2c2c2e;--brand:#5686fe;--brand-hover:#679efe;--ring:rgba(86,134,254,.2);--error:#ff6b6b;--ok:#4ed17e}
*{box-sizing:border-box}
html,body{height:100%}
body{margin:0;background:var(--bg);color:var(--text);font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,'PingFang SC','Microsoft YaHei',sans-serif;display:flex;align-items:center;justify-content:center;padding:24px;-webkit-font-smoothing:antialiased}
.login{width:100%;max-width:400px;display:flex;flex-direction:column;align-items:center;text-align:center}
.logo{height:24px;width:auto;margin-bottom:44px;user-select:none}
h1{margin:0 0 8px;font-size:24px;line-height:32px;font-weight:600;color:var(--text)}
.sub{margin:0 0 28px;font-size:14px;line-height:22px;color:var(--tertiary)}
form{width:100%}
.field{display:flex;align-items:center;height:52px;padding:0 20px;border:1px solid var(--line);border-radius:24px;background:var(--input);transition:border-color .2s,box-shadow .2s}
.field:focus-within{border-color:var(--brand);box-shadow:0 0 0 4px var(--ring)}
.field input{width:100%;height:100%;border:0;outline:0;background:transparent;color:var(--text);font-family:inherit;font-size:16px;line-height:24px}
.field input::placeholder{color:var(--tertiary)}
button{margin-top:14px;width:100%;height:44px;border:0;border-radius:22px;background:var(--brand);color:#fff;font-family:inherit;font-size:15px;font-weight:500;cursor:pointer;transition:background .2s}
button:hover:not(:disabled){background:var(--brand-hover)}
button:disabled{opacity:.6;cursor:not-allowed}
.msg{margin:12px 0 0;min-height:20px;font-size:13px;line-height:20px;color:var(--tertiary)}
.msg.err{color:var(--error)}
.msg.ok{color:var(--ok)}
.caveat{margin:44px 0 0;font-size:12px;line-height:18px;color:var(--tertiary);user-select:none}
@media(max-width:439px){h1{font-size:20px;line-height:28px;font-weight:500}.logo{margin-bottom:32px}}
`

export const loginPage = (error = '') => `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>登录 · DeepSeek</title>
<script>try{var p=localStorage.getItem('chat-demo:theme-preference');if(p==='light'||p==='dark')document.documentElement.dataset.theme=p}catch(e){}</script>
<style>${loginCss}</style></head>
<body><main class="login">
<img class="logo" src="/brand/logo-blue.svg" alt="DeepSeek">
<h1>欢迎回来</h1>
<p class="sub">输入管理员密码以继续</p>
<form id="form">
  <div class="field"><input id="pw" type="password" placeholder="密码" autocomplete="current-password" autofocus required aria-label="管理员密码"></div>
  <button id="submit" type="submit">登录</button>
  <p id="msg" class="msg err">${error ? escapeHtml(error) : ''}</p>
</form>
<p class="caveat">内容由 AI 生成，请仔细甄别</p>
</main><script>
${sharedJs}
const form = $('form')
form.addEventListener('submit', async (event) => {
  event.preventDefault()
  const button = $('submit'); button.disabled = true
  try {
    const response = await fetch('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: $('pw').value }) })
    const body = await response.json().catch(() => ({}))
    if (!response.ok) { msg($('msg'), body.error || '密码错误', false); $('pw').select(); return }
    location.replace('/')
  } catch (error) { msg($('msg'), '无法连接服务器', false) }
  finally { button.disabled = false }
})
</script></body></html>`

export const setupPage = (error = '') => `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>初始化 · DeepSeek</title>
<script>try{var p=localStorage.getItem('chat-demo:theme-preference');if(p==='light'||p==='dark')document.documentElement.dataset.theme=p}catch(e){}</script>
<style>${loginCss}</style></head>
<body><main class="login">
<img class="logo" src="/brand/logo-blue.svg" alt="DeepSeek">
<h1>首次设置</h1>
<p class="sub">为管理员账户设置一个登录密码（至少 8 位）</p>
<form id="form">
  <div class="field"><input id="pw" type="password" placeholder="设置密码" autocomplete="new-password" autofocus required aria-label="设置管理员密码"></div>
  <div class="field" style="margin-top:12px"><input id="pw2" type="password" placeholder="再次输入密码" autocomplete="new-password" required aria-label="确认管理员密码"></div>
  <button id="submit" type="submit">完成设置</button>
  <p id="msg" class="msg err">${error ? escapeHtml(error) : ''}</p>
</form>
<p class="caveat">该密码用于所有设备的登录，请妥善保管</p>
</main><script>
${sharedJs}
const form = $('form')
form.addEventListener('submit', async (event) => {
  event.preventDefault()
  const password = $('pw').value
  if (password.length < 8) { msg($('msg'), '密码至少 8 位', false); return }
  if (password !== $('pw2').value) { msg($('msg'), '两次输入的密码不一致', false); return }
  const button = $('submit'); button.disabled = true
  try {
    const response = await fetch('/api/setup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password }) })
    const body = await response.json().catch(() => ({}))
    if (!response.ok) { msg($('msg'), body.error || '设置失败', false); return }
    location.replace('/')
  } catch (error) { msg($('msg'), '无法连接服务器', false) }
  finally { button.disabled = false }
})
</script></body></html>`

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])

export const adminPage = () => `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>管理后台 · deepseek-local-chat</title><style>${baseCss}</style></head>
<body><div class="wide">
  <div class="top">
    <div class="grow"><h1 style="margin:0">deepseek-local-chat</h1><div class="muted small">管理后台</div></div>
    <a href="/"><button class="ghost" type="button">返回聊天</button></a>
    <button class="ghost" type="button" id="logout">退出登录</button>
  </div>

  <div class="panel">
    <h2>概览</h2>
    <div class="stats">
      <div class="stat"><b id="stat-devices">-</b><span class="small muted">在线设备</span></div>
      <div class="stat"><b id="stat-sessions">-</b><span class="small muted">共享会话</span></div>
      <div class="stat"><b id="stat-messages">-</b><span class="small muted">消息总数</span></div>
      <div class="stat"><b id="stat-key">-</b><span class="small muted">共享 API Key</span></div>
    </div>
  </div>

  <div class="panel">
    <div class="row"><h2 class="grow">登录设备</h2><button class="ghost" type="button" id="kick-all">踢出其他设备</button></div>
    <table><thead><tr><th>设备</th><th>IP</th><th class="hide-sm">登录时间</th><th>最后活跃</th><th>到期</th><th></th></tr></thead>
    <tbody id="devices"><tr><td colspan="6" class="muted">加载中…</td></tr></tbody></table>
    <p id="device-msg" class="msg"></p>
  </div>

  <div class="panel">
    <h2>共享 API Key</h2>
    <p class="small muted">所有登录用户共用这一个 Key；Key 只保存在服务器，不会下发到浏览器。</p>
    <div class="row"><input id="api-key" type="password" placeholder="sk-..." autocomplete="off" class="grow"><button type="button" id="save-key">保存 Key</button></div>
    <p id="key-msg" class="msg"></p>
  </div>

  <div class="panel">
    <h2>上游 API</h2>
    <p class="small muted">支持任何兼容 Anthropic / DeepSeek 接口的第三方或自建端点；模型名留空则沿用请求内的模型。</p>
    <div class="row"><input id="api-base" placeholder="https://api.deepseek.com" spellcheck="false" class="grow"></div>
    <div class="row" style="margin-top:10px"><input id="api-model" placeholder="模型名称（可选）" spellcheck="false" class="grow"><button type="button" id="save-api-config">保存</button></div>
    <p id="api-config-msg" class="msg"></p>
  </div>

  <div class="panel">
    <h2>修改管理员密码</h2>
    <p class="small muted">修改后不会踢出已登录设备，需要的话请在上面手动踢出。</p>
    <div class="row"><input id="pw-old" type="password" placeholder="当前密码" class="grow"><input id="pw-new" type="password" placeholder="新密码（至少 8 位）" class="grow"><button type="button" id="save-pw">修改</button></div>
    <p id="pw-msg" class="msg"></p>
  </div>

  <div class="panel">
    <h2>共享聊天记录</h2>
    <p class="small muted">清空后所有设备的聊天记录都会删除，且无法恢复。</p>
    <button class="danger" type="button" id="clear-chats">清空全部聊天记录</button>
    <p id="clear-msg" class="msg"></p>
  </div>
</div>
<script>
${sharedJs}
const request = async (url, options) => {
  const response = await fetch(url, options)
  const body = await response.json().catch(() => ({}))
  if (response.status === 401) { location.replace('/login'); throw new Error('未登录') }
  if (!response.ok) throw new Error(body.error || ('请求失败 ' + response.status))
  return body
}
const load = async () => {
  const data = await request('/api/admin/overview')
  $('stat-devices').textContent = data.devices.length
  $('stat-sessions').textContent = data.stats.sessions
  $('stat-messages').textContent = data.stats.messages
  $('stat-key').textContent = data.apiKeySet ? '已配置' : '未配置'
  $('api-base').value = data.apiBaseUrl || ''
  $('api-model').value = data.apiModel || ''
  const rows = data.devices.map((device) => {
    const tr = document.createElement('tr')
    const cell = (text, className) => {
      const td = document.createElement('td')
      if (className) td.className = className
      td.textContent = text
      return td
    }
    const first = document.createElement('td')
    const name = document.createElement('div')
    name.textContent = device.device
    if (device.current) {
      const pill = document.createElement('span')
      pill.className = 'pill'
      pill.textContent = '当前设备'
      name.append(' ', pill)
    }
    const ua = document.createElement('div')
    ua.className = 'mono muted hide-sm'
    ua.textContent = device.ua.slice(0, 70)
    first.append(name, ua)
    const actions = document.createElement('td')
    const button = document.createElement('button')
    button.className = device.current ? 'ghost' : 'danger'
    button.dataset.id = device.id
    button.textContent = device.current ? '退出登录' : '踢出'
    actions.append(button)
    tr.append(
      first,
      cell(device.ip, 'mono'),
      cell(fmt(device.createdAt), 'hide-sm'),
      cell(fmt(device.lastSeenAt)),
      cell(fmt(device.expiresAt)),
      actions
    )
    return tr
  })
  $('devices').replaceChildren(...rows)
  return data
}
const boot = async () => {
  try {
    const data = await load()
    $('api-key').placeholder = data.apiKeySet ? '已配置，留空表示不修改' : 'sk-...'
  } catch (error) { $('device-msg').textContent = error.message; $('device-msg').className = 'msg err' }
}
boot()
$('devices').addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-id]')
  if (!button) return
  button.disabled = true
  try { await request('/api/admin/devices/' + encodeURIComponent(button.dataset.id), { method: 'DELETE' }); await load(); $('device-msg').textContent = '已踢出'; $('device-msg').className = 'msg ok' }
  catch (error) { $('device-msg').textContent = error.message; $('device-msg').className = 'msg err'; button.disabled = false }
})
$('kick-all').addEventListener('click', async () => {
  if (!confirm('确定踢出其他所有设备？')) return
  try { const result = await request('/api/admin/devices', { method: 'DELETE' }); await load(); $('device-msg').textContent = '已踢出 ' + result.count + ' 台设备'; $('device-msg').className = 'msg ok' }
  catch (error) { $('device-msg').textContent = error.message; $('device-msg').className = 'msg err' }
})
$('save-key').addEventListener('click', async () => {
  try { await request('/api/admin/api-key', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ apiKey: $('api-key').value }) }); $('api-key').value = ''; await load(); $('key-msg').textContent = '已保存'; $('key-msg').className = 'msg ok' }
  catch (error) { $('key-msg').textContent = error.message; $('key-msg').className = 'msg err' }
})
$('save-api-config').addEventListener('click', async () => {
  try { await request('/api/admin/api-config', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ baseUrl: $('api-base').value, model: $('api-model').value }) }); $('api-config-msg').textContent = '已保存'; $('api-config-msg').className = 'msg ok' }
  catch (error) { $('api-config-msg').textContent = error.message; $('api-config-msg').className = 'msg err' }
})
$('save-pw').addEventListener('click', async () => {
  try { await request('/api/admin/password', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ oldPassword: $('pw-old').value, newPassword: $('pw-new').value }) }); $('pw-old').value = ''; $('pw-new').value = ''; $('pw-msg').textContent = '密码已修改'; $('pw-msg').className = 'msg ok' }
  catch (error) { $('pw-msg').textContent = error.message; $('pw-msg').className = 'msg err' }
})
$('clear-chats').addEventListener('click', async () => {
  if (!confirm('确定清空所有共享聊天记录？此操作不可恢复。')) return
  try { await request('/api/admin/clear', { method: 'POST' }); await load(); $('clear-msg').textContent = '已清空'; $('clear-msg').className = 'msg ok' }
  catch (error) { $('clear-msg').textContent = error.message; $('clear-msg').className = 'msg err' }
})
$('logout').addEventListener('click', async () => { await fetch('/api/logout', { method: 'POST' }).catch(() => {}); location.replace('/login') })
</script></body></html>`
