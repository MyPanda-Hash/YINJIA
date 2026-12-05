// 看 localStorage 里工厂/令牌怎么存,并尝试用接口登录测试库后写回
const task = await taskSpace('bsd-gift-factory')
const page = task.page('p1')
const log = (...a) => console.log('[ego]', ...a)

await page.goto('http://localhost:5173/#/panelx/list/PU_ORDER', { timeout: 45000 })
await page.waitForTimeout(12000)

const info = await page.evaluate(() => {
  const out = {}
  for (const k of ['mes_factory', 'mes_user', 'mes_login_date']) out[k] = localStorage.getItem(k)
  const tk = localStorage.getItem('mes_token') || ''
  out.tokenLen = tk.length
  try {
    const payload = JSON.parse(atob(tk.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    out.tokenKeys = Object.keys(payload)
    out.tokenDb = payload.db || payload.database || payload.factory || payload.dbName || '(无 db 字段)'
    out.tokenSample = JSON.stringify(payload).slice(0, 220)
  } catch (e) { out.tokenErr = String(e).slice(0, 80) }
  return out
})
console.log(JSON.stringify(info, null, 2))
await task.finish({ keep: [] })
