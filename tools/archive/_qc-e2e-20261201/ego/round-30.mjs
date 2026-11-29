// 2026-12-01 本地取证(改后 class · 8091 · 测试账套 YJ_TEST)——修正:注入 token 后必须整页重载(哈希跳转不重启 pinia)
import { readFileSync } from 'node:fs'
const task = await taskSpace('qc-e2e-local-20261201')
const page = task.page('p1')
const login = JSON.parse(readFileSync('C:/Users/Lenovo/ego/qc-e2e-20261201/login-local.json', 'utf8'))
const BASE = 'http://127.0.0.1:8091'

const shot = async (name) => {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(400)
  } catch (e) { console.log('restore skip: ' + e.message) }
  await page.screenshot({ path: `C:/Users/Lenovo/ego/qc-e2e-20261201/${name}.png` })
}

await page.goto(BASE + '/', { timeout: 60000 })
await page.waitForTimeout(2500)
await page.evaluate((d) => {
  localStorage.setItem('mes_token', d.token)
  localStorage.setItem('mes_user', JSON.stringify(d.user))
  localStorage.setItem('mes_factory', JSON.stringify({ code: 'YJ_TEST', name: 'YINJIA-MES·测试库' }))
  localStorage.setItem('mes_login_date', new Date().toISOString().slice(0, 10))
}, login)
// 整页重载,让 app 重新读 token(只改 hash 不会重启 pinia)
await page.goto(BASE + '/?r=' + Date.now() + '#/dashboard', { timeout: 60000 })
await page.waitForTimeout(6000)
console.log('登录后页头: ' + (await page.evaluate(() => (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 120))))

// ① 品质监控 看板(全部状态 + 搜物料)
await page.goto(BASE + '/?r=' + Date.now() + '#/qc/flowMonitor', { timeout: 60000 })
await page.waitForTimeout(7000)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('button, .el-radio-button__inner')].find((e) => (e.textContent || '').replace(/\s+/g, '') === '看板')
  if (b) b.click()
})
await page.waitForTimeout(1200)
await page.evaluate(() => {
  const sel = [...document.querySelectorAll('.el-select')].find((e) => (e.textContent || '').includes('未完成'))
  if (sel) sel.querySelector('.el-select__wrapper')?.click()
})
await page.waitForTimeout(900)
await page.evaluate(() => {
  const el = [...document.querySelectorAll('.el-select-dropdown__item')].find((o) => (o.textContent || '').replace(/\s+/g, '') === '全部')
  if (el) el.click()
})
await page.waitForTimeout(2500)
await page.evaluate(() => {
  const inp = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('搜索单号'))
  if (!inp) return
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(inp, 'YJ-XH-002')
  inp.dispatchEvent(new Event('input', { bubbles: true }))
  inp.dispatchEvent(new Event('keydown', { key: 'Enter', keyCode: 13, bubbles: true }))
})
await page.waitForTimeout(3500)
const board = await page.evaluate(() => {
  const t = (document.body.innerText || '').replace(/\s+/g, ' ')
  const i = t.indexOf('20261129')
  return i > 0 ? t.slice(Math.max(0, i - 80), i + 560) : '(未出现本次批次)'
})
console.log('看板: ' + board)
await shot('round-30-local-board')

// ② 暂收退回单
await page.goto(BASE + '/?r=' + Date.now() + '#/panelx/list/QC_RETURN?docNo=TH-2026-11-0018', { timeout: 60000 })
await page.waitForTimeout(9000)
console.log('退回单页: ' + (await page.evaluate(() => (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 340))))
await shot('round-31-local-return')

// ③ 不合格品处理单(驳回后回草稿)
await page.goto(BASE + '/?r=' + Date.now() + '#/panelx/list/QC_TC_IN?docNo=TCI-2026-11-0010', { timeout: 60000 })
await page.waitForTimeout(9000)
console.log('处理单页: ' + (await page.evaluate(() => (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 340))))
await shot('round-32-local-tcin')
