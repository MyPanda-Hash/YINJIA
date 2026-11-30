// 第 50 轮:新版式取证(不合格品处理单升到中间并列格)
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
const pick = async (text) => {
  await page.evaluate((t) => {
    const els = [...document.querySelectorAll('button, .el-radio-button__inner, .el-select-dropdown__item, .el-select')]
    const el = els.find((e) => (e.textContent || '').replace(/\s+/g, '') === t)
    if (el) el.click()
  }, text)
  await page.waitForTimeout(1800)
}

await page.goto(BASE + '/?r=' + Date.now() + '#/qc/flowMonitor', { timeout: 60000 })
await page.waitForTimeout(8000)
await pick('看板')
await page.evaluate(() => {
  const sel = [...document.querySelectorAll('.el-select')].find((e) => (e.textContent || '').includes('未完成'))
  if (sel) sel.querySelector('.el-select__wrapper')?.click()
})
await page.waitForTimeout(900)
await pick('全部')
await page.waitForTimeout(3000)
console.log('看板: ' + (await page.evaluate(() => {
  const x = (document.body.innerText || '').replace(/\s+/g, ' ')
  const i = x.indexOf('物料批号与物料编码')
  return x.slice(i, i + 700)
})))
await shot('round-81-no-route-board')
