// 第 3 轮:测试库里看「采购订单」新增表单长什么样(要跑完整链路,先摸清表单字段)
import { readFileSync } from 'node:fs'
const task = await taskSpace('qc-e2e-20261201')
const page = task.page('p1')
const login = JSON.parse(readFileSync('C:/Users/Lenovo/ego/qc-e2e-20261201/login-test.json', 'utf8'))

await page.goto('http://36.140.66.163:8090/', { timeout: 60000 })
await page.waitForTimeout(1500)
await page.evaluate((d) => {
  localStorage.setItem('mes_token', d.token)
  localStorage.setItem('mes_user', JSON.stringify(d.user))
  localStorage.setItem('mes_factory', JSON.stringify({ code: 'YJ_TEST', name: 'YINJIA-MES·测试库' }))
}, login)

await page.goto('http://36.140.66.163:8090/#/panelx/list/PU_ORDER', { timeout: 60000 })
await page.waitForTimeout(7000)

const before = await page.evaluate(() => ({
  hash: location.hash,
  buttons: [...document.querySelectorAll('.px-toolbar button, .toolbar button, .el-button')]
    .map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 30),
  rows: document.querySelectorAll('.el-table__row').length,
  head: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 240),
}))
console.log('BEFORE: ' + JSON.stringify(before, null, 2))

// 点「新增」
const clicked = await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').replace(/\s+/g, ' ').trim() === '新增')
  if (!b) return false
  b.click()
  return true
})
console.log('点击新增=' + clicked)
await page.waitForTimeout(3500)

const after = await page.evaluate(() => ({
  hash: location.hash,
  labels: [...document.querySelectorAll('label, .el-form-item__label')].map((l) => (l.textContent || '').trim()).filter(Boolean).slice(0, 40),
  inputs: [...document.querySelectorAll('input')].map((i) => ({ ph: i.placeholder, val: i.value })).slice(0, 30),
  body: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 500),
}))
console.log('AFTER: ' + JSON.stringify(after, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/qc-e2e-20261201/round-12-po-new.png' })
