// round-06:半成品打印列表仍显示 0 —— 绕缓存复验 + 抓组件真实状态
const OUT = 'D:/YINJIA-main/tools/archive/_semi-print-pick-photo-20261205/ego'
const HOST = 'http://127.0.0.1:8091'
const task = await taskSpace('semi-print-pick-photo-20261205')
const page = task.page('p1')

const login = await fetch(HOST + '/api/auth/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ userName: 'admin', password: '123456' }),
}).then((r) => r.json())
await page.goto(HOST + '/#/login', { timeout: 60000 })
await page.waitForTimeout(1200)
await page.evaluate((arg) => {
  localStorage.setItem('mes_token', arg.token)
  localStorage.setItem('mes_user', JSON.stringify(arg.user))
  localStorage.setItem('mes_locale', 'zh-CN')
}, { token: login.data.token, user: login.data.user })

// 绕过缓存:整页重新加载(带查询串),再进列表页
await page.goto(HOST + '/?v=' + Date.now() + '#/panelx/list/MOBILE_SEMI_PRINT', { timeout: 60000 })
await page.waitForTimeout(4000)

const info = await page.evaluate(async () => {
  const q = (s) => document.querySelector(s)
  const token = localStorage.getItem('mes_token')
  // 从页面里按页面自己的调用方式打一遍(同参数)
  const r = await fetch('/api/px/semi/print/open?keyword=&days=90', { headers: { Authorization: 'Bearer ' + token } })
  const body = await r.json()
  return {
    hash: location.hash,
    groups: [...document.querySelectorAll('.ms-grp-title,.ms-grp-num')].map((n) => (n.textContent || '').trim()),
    docs: [...document.querySelectorAll('.ms-doc')].map((n) => (n.textContent || '').replace(/\s+/g, ' ').trim()),
    err: (q('.ms-err') || {}).textContent?.trim() || '',
    apiBody: JSON.stringify(body).slice(0, 300),
    scriptSrc: [...document.querySelectorAll('script[src]')].map((s) => s.getAttribute('src')).slice(0, 4),
  }
})
console.log('info =', JSON.stringify(info, null, 1))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
} catch (e) { console.log('window skip: ' + e.message) }
console.log('shot =', await page.screenshot({ path: `${OUT}/34-semi-print-list-recheck.png` }))
await task.finish({ keep: [] })
