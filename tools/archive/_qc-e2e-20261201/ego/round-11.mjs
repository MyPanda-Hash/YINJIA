// 2026-12-01 全链路复跑 —— 第 2 轮:把会话切到「测试库(YJ_TEST)」(零影响正式账)
import { readFileSync } from 'node:fs'
const task = await taskSpace('qc-e2e-20261201')
const page = task.page('p1')
const login = JSON.parse(readFileSync('C:/Users/Lenovo/ego/qc-e2e-20261201/login-test.json', 'utf8'))

await page.goto('http://36.140.66.163:8090/', { timeout: 60000 })
await page.waitForTimeout(2500)
await page.evaluate((d) => {
  localStorage.setItem('mes_token', d.token)
  localStorage.setItem('mes_user', JSON.stringify(d.user))
  localStorage.setItem('mes_factory', JSON.stringify({ code: 'YJ_TEST', name: 'YINJIA-MES·测试库' }))
  localStorage.setItem('mes_login_date', new Date().toISOString().slice(0, 10))
}, login)

await page.goto('http://36.140.66.163:8090/#/dashboard', { timeout: 60000 })
await page.waitForTimeout(5000)
const top = await page.evaluate(() => ({
  hash: location.hash,
  head: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 160),
}))
console.log(JSON.stringify(top, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/qc-e2e-20261201/round-11-testledger.png' })
