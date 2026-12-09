// 复查:jxg 账号在「生产领料单(MATERIAL_OUT)」看不到「审核」按钮
// 目标 = 读三件事:①当前登录人/locale ②getPanelConfig 下发的 buttonGroups ③工具栏真实渲染的按钮文字
const task = await taskSpace('audit-btn-20261216')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/MATERIAL_OUT', { timeout: 40000 })
await page.waitForTimeout(6000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

const out = await page.evaluate(async () => {
  const token = localStorage.getItem('mes_token')
  const keys = Object.keys(localStorage)
  const raw = localStorage.getItem('mes_user') || localStorage.getItem('user') || ''
  const toolbar = [...document.querySelectorAll('.tools .tb-group .tb-main, .tools .toolbar-query-btn')]
    .map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim())
  const all = [...document.querySelectorAll('.tools')].map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim())
  let cfg = null
  try {
    const r = await fetch('/api/px/getPanelConfig?panelCode=MATERIAL_OUT', { headers: { Authorization: 'Bearer ' + token } })
    const j = await r.json()
    const d = j?.data || j
    cfg = (d?.metadata?.buttonGroups || []).map((g) => ({ name: g.name, actions: g.actions }))
  } catch (e) { cfg = 'ERR ' + e.message }
  let me = null
  try {
    const r2 = await fetch('/api/auth/me', { headers: { Authorization: 'Bearer ' + token } })
    const j2 = await r2.json()
    const u = j2?.data || j2
    me = { code: r2.status, userName: u?.userName, isAdmin: u?.isAdmin, approvePanels: (u?.approvePanels || []).length ? u.approvePanels : u?.approvePanels }
  } catch (e) { me = 'ERR ' + e.message }
  return { hash: location.hash, token: !!token, keys, userRaw: raw.slice(0, 400), toolbar, all, cfg, me }
})
console.log(JSON.stringify(out, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/audit-btn-20261216/round-01.png' })
await task.finish({ keep: [] })
