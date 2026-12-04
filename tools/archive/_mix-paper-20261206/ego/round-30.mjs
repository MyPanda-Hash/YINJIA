// round-30.mjs — 演示:有「配方版本号」的产品走扫码混料,看界面长什么样
//   产品 C-95-13 的混料物料清单版本号 = V0001;工单行 GD-2026-11-0007 #5
//   ① 进明细页:抬头是否有「配方版本号 V0001」、工艺参数卡、明细 2 项
//   ② 扫一个本单物料(YJ-XH-002):出现解锁卡(物料/应投/待投),截图
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/MOBILE_MIX_SCAN/doc?wo=GD-2026-11-0007&line=5', { timeout: 60000 })
await page.waitForTimeout(5000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

const head = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    title: txt(document.querySelector('.mp-title') || {}),
    kvs: [...document.querySelectorAll('.mp-kv')].map(txt),
    lines: [...document.querySelectorAll('.mp-line')].map((el) => txt(el).slice(0, 90)),
    paramInputs: [...document.querySelectorAll('.mp-param input')].map((i) => ({ ph: i.placeholder || '', val: i.value || '' })),
    scale: txt(document.querySelector('.mp-scale') || {}),
  }
})
console.log('头部/明细: ' + JSON.stringify(head, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r30-mixdoc-versioned.png' })

// ② 扫码(用输入框模拟扫码枪):物料码 = 存货编码|批号
const scanned = await page.evaluate(async () => {
  const input = document.querySelector('.mp-row input')
  if (!input) return { ok: false, reason: 'no-input' }
  const setVal = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setVal.call(input, 'YJ-XH-002|20261206001')
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', bubbles: true }))
  return { ok: true }
})
await page.waitForTimeout(2500)
const afterScan = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    unlocked: !!document.querySelector('.mp-mat'),
    matCard: txt(document.querySelector('.mp-mat') || {}),
    qtyBox: txt(document.querySelector('.mp-live') || {}),
    buttons: [...document.querySelectorAll('.mp-row .el-button')].map(txt).filter(Boolean),
    tip: (document.querySelector('.mp-qty-tip') || {}).textContent || '',
    err: (document.querySelector('.mp-err') || {}).textContent || '',
  }
})
console.log('扫码后: ' + JSON.stringify({ scanned, afterScan }, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r30b-scanned.png' })
