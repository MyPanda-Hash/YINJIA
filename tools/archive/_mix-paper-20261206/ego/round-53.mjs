// round-53.mjs — 重载明细页(确保读到已确认 2/2)→ 填转速 → 提交 → 看是否跳到半成品称重页
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/index.html?cb=' + Date.now() + '#/panelx/list/MOBILE_MIX_SCAN/doc?wo=GD-2026-11-0007&line=5', { timeout: 60000 })
await page.waitForTimeout(5000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }

const before = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const kv = [...document.querySelectorAll('.mp-kv')].map(txt)
  const btn = document.querySelector('.mp-foot-btn')
  return {
    进度: kv.find((t) => t.includes('混料进度')) || '',
    按钮: btn ? txt(btn) : '',
    按钮disabled: btn ? (btn.disabled || btn.classList.contains('is-disabled')) : null,
    配方版本号: kv.find((t) => t.includes('配方版本号')) || '',
  }
})
console.log('加载后: ' + JSON.stringify(before, null, 2))

// 转速:下拉里手输 1500
await page.evaluate(async () => {
  const sel = document.querySelector('.mp-param .el-select .el-select__wrapper') || document.querySelector('.mp-param .el-select')
  if (sel) sel.click()
  await new Promise((r) => setTimeout(r, 400))
  const input = document.querySelector('.mp-param .el-select input')
  const setVal = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setVal.call(input, '1500')
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await new Promise((r) => setTimeout(r, 500))
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }))
})
await page.waitForTimeout(600)

// 提交
await page.evaluate(() => { const b = document.querySelector('.mp-foot-btn'); if (b) b.click() })
await page.waitForTimeout(1500)
const dlg = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return { text: txt(document.querySelector('.el-message-box') || {}), buttons: [...document.querySelectorAll('.el-message-box__btns button')].map(txt) }
})
console.log('确认框: ' + JSON.stringify(dlg))
await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const ok = [...document.querySelectorAll('.el-message-box__btns button')].find((b) => txt(b).includes('确定提交'))
  if (ok) ok.click()
})
await page.waitForTimeout(5000)

const after = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    hash: location.hash,
    title: txt(document.querySelector('.sd-title') || {}),
    state: txt(document.querySelector('.sd-state') || {}),
    body: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 320),
  }
})
console.log('提交后: ' + JSON.stringify(after, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r53-after-submit.png' })
