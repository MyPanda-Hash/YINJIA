// 第 31 轮:品质监控只看本次这一行(按送料暂收单号精确定位),看板 + 列表各一张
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
const setSearch = async (kw) => {
  await page.evaluate((k) => {
    const inp = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('搜索单号'))
    if (!inp) return
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(inp, k)
    inp.dispatchEvent(new Event('input', { bubbles: true }))
    inp.dispatchEvent(new Event('keydown', { key: 'Enter', keyCode: 13, bubbles: true }))
  }, kw)
  await page.waitForTimeout(3500)
}
const pick = async (text) => {
  await page.evaluate((t) => {
    const els = [...document.querySelectorAll('button, .el-radio-button__inner, .el-select-dropdown__item, .el-select')]
    const el = els.find((e) => (e.textContent || '').replace(/\s+/g, '') === t)
    if (el) el.click()
  }, text)
  await page.waitForTimeout(1500)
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
await setSearch('SL-2026-11-0013')

const board = await page.evaluate(() => {
  const t = (document.body.innerText || '').replace(/\s+/g, ' ')
  return { has: t.includes('SL-2026-11-0013'), tail: t.slice(t.indexOf('物料批号与物料编码'), t.indexOf('物料批号与物料编码') + 620) }
})
console.log(JSON.stringify(board, null, 1))
await shot('round-33-local-board-ours')

await pick('列表')
await setSearch('SL-2026-11-0013')
console.log('列表行: ' + (await page.evaluate(() => {
  const t = (document.body.innerText || '').replace(/\s+/g, ' ')
  const i = t.indexOf('20261129')
  return i > 0 ? t.slice(Math.max(0, i - 40), i + 420) : '(无)'
})))
await shot('round-34-local-list-ours')
