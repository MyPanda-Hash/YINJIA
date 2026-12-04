// round-51.mjs — 合并后全流程:扫料已确认 → 填工艺参数(转速用下拉) → 点「提交」→
//   ① 不弹/不打混料报表 ② 直接跳到「半成品称重 · 打标」那一单的页面 ③ 混料记录里已有这张单
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/MOBILE_MIX_SCAN/doc?wo=GD-2026-11-0007&line=5', { timeout: 60000 })
await page.waitForTimeout(4500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }

// ① 转速:下拉里直接输入一个新的(allow-create),再回车
const speed = await page.evaluate(async () => {
  const sel = document.querySelector('.mp-param .el-select .el-select__wrapper') || document.querySelector('.mp-param .el-select')
  if (sel) sel.click()
  await new Promise((r) => setTimeout(r, 500))
  const input = document.querySelector('.mp-param .el-select input')
  if (!input) return { ok: false, reason: 'no-input' }
  const setVal = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setVal.call(input, '1500')
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await new Promise((r) => setTimeout(r, 600))
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }))
  return { ok: true }
})
await page.waitForTimeout(800)
const paramsNow = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const inputs = [...document.querySelectorAll('.mp-param input')].map((i) => i.value)
  return { inputs, selected: txt(document.querySelector('.mp-param .el-select') || {}) }
})
console.log('转速填写: ' + JSON.stringify({ speed, paramsNow }, null, 2))

// ② 点「提交」→ 确认框 → 确定提交
await page.evaluate(() => {
  const btn = document.querySelector('.mp-foot-btn')
  if (btn) btn.click()
})
await page.waitForTimeout(1200)
const dialog = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const box = document.querySelector('.el-message-box')
  return {
    hasDialog: !!box,
    text: txt(box || {}),
    buttons: [...document.querySelectorAll('.el-message-box__btns button')].map(txt),
  }
})
console.log('确认框: ' + JSON.stringify(dialog, null, 2))
await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const ok = [...document.querySelectorAll('.el-message-box__btns button')].find((b) => txt(b).includes('确定提交'))
  if (ok) ok.click()
})
await page.waitForTimeout(4500)

const after = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    hash: location.hash,
    title: txt(document.querySelector('.sd-title') || document.querySelector('.mp-title') || {}),
    bodyHead: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 260),
  }
})
console.log('提交后: ' + JSON.stringify(after, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r51-after-submit.png' })
