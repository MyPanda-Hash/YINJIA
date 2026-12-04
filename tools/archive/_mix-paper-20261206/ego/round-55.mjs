// round-55.mjs — 转速(autocomplete)录入 + 提交 → 半成品称重页;再查库确认 转速 真的落库
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/index.html?cb=' + Date.now() + '#/panelx/list/MOBILE_MIX_SCAN/doc?wo=GD-2026-11-0007&line=5', { timeout: 60000 })
await page.waitForTimeout(5000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }

const typed = await page.evaluate(async () => {
  const inputs = [...document.querySelectorAll('.mp-param input')]
  // 工艺参数四格:开始/结束(datetime)、转速(autocomplete)、物料水分
  const speed = inputs.find((i) => (i.placeholder || '').includes('转速')) || inputs[2]
  const water = inputs.find((i) => (i.placeholder || '').includes('8.5')) || inputs[3]
  const setVal = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setVal.call(speed, '1500')
  speed.dispatchEvent(new Event('input', { bubbles: true }))
  speed.dispatchEvent(new Event('change', { bubbles: true }))
  setVal.call(water, '8.5%')
  water.dispatchEvent(new Event('input', { bubbles: true }))
  water.dispatchEvent(new Event('change', { bubbles: true }))
  await new Promise((r) => setTimeout(r, 400))
  return { values: inputs.map((i) => i.value) }
})
console.log('填完: ' + JSON.stringify(typed))

await page.evaluate(() => { const b = document.querySelector('.mp-foot-btn'); if (b) b.click() })
await page.waitForTimeout(1500)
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
  }
})
console.log('提交后: ' + JSON.stringify(after, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r55-semi-page.png' })
