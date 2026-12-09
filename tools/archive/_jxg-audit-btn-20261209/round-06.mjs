// round-06:现场 8090 **正式库(YJ)** —— 组织架构里 jxg(蒋小刚) 的真实角色 + 角色清单
const task = await taskSpace('audit-btn-20261216')
const page = await task.newPage()
await page.goto('http://36.140.66.163:8090/', { timeout: 60000 })
await page.waitForTimeout(5000)

// 直接打登录接口拿「正式库」会话(factory 不传 = 正式),再写回 localStorage 供前端使用
const login = await page.evaluate(async () => {
  const r = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userName: 'admin', password: '123456' }),
  })
  const j = await r.json()
  const d = j?.data || j
  if (!d?.token) return { code: r.status, body: JSON.stringify(j).slice(0, 300) }
  localStorage.setItem('mes_token', d.token)
  localStorage.setItem('mes_user', JSON.stringify(d.user || {}))
  localStorage.setItem('mes_factory', JSON.stringify({ code: d.user?.factory || 'PROD', name: 'YINJIA-MES' }))
  return { code: r.status, factory: d.user?.factory, userName: d.user?.userName, isAdmin: d.user?.isAdmin }
})
console.log('LOGIN ' + JSON.stringify(login))

await page.goto('http://36.140.66.163:8090/#/sys/org', { timeout: 60000 })
await page.waitForTimeout(9000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

const out = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('tr')]
    .map((tr) => (tr.innerText || '').replace(/\s+/g, ' ').trim())
    .filter((t) => t.includes('jxg') || t.includes('蒋小刚'))
  const roleRows = [...document.querySelectorAll('tr')]
    .map((tr) => (tr.innerText || '').replace(/\s+/g, ' ').trim())
    .filter((t) => /仓|审核|管理/.test(t) && t.length < 60)
  return {
    factoryChip: (document.querySelector('.doc-chip, .factory, header')?.innerText || '').replace(/\s+/g, ' ').slice(0, 120),
    header: (document.body.innerText || '').slice(0, 120).replace(/\s+/g, ' '),
    jxgRows: rows,
    roleRows: roleRows.slice(0, 25),
  }
})
console.log(JSON.stringify(out, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/audit-btn-20261216/round-06-org-prod.png' })
