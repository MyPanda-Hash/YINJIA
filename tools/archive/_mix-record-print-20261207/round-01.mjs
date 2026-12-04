/**
 * round-01 —— 混料记录页(5173 源码版):确认新按钮在、能选中单据。
 */
const task = await taskSpace('mix-record-print-20261207')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/WO_MIXING_LIST', { timeout: 60000 })
await page.waitForTimeout(4000)

// 窗口恢复(最小化时截图会失败)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

const state = await page.evaluate(() => {
  const inputs = [...document.querySelectorAll('input')].map((i) => i.placeholder || i.type)
  return {
    hash: location.hash,
    needLogin: inputs.some((p) => String(p).includes('密码')),
    inputs,
    buttons: [...document.querySelectorAll('button')].map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 20),
    docs: [...document.querySelectorAll('.mr-doc-no')].map((e) => e.textContent.trim()),
    hasExport: document.body.innerText.includes('导出 Excel'),
    hasPrint: [...document.querySelectorAll('.mr-controls button')].some((b) => (b.textContent || '').includes('打印')),
  }
})
console.log(JSON.stringify(state, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-record-print-20261207/round-01.png' })
