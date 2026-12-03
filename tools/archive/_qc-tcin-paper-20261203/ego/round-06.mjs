// round-06: 诊断列表页结构(按钮在哪、纸面/右栏是否在)
const task = await taskSpace('qc-tcin-paper-20261203')
const page = task.page('p1')
const shot = (name) => `C:/Users/Lenovo/ego/qc-tcin-paper-20261203/${name}`
const sleep = (ms) => page.waitForTimeout(ms)

await page.goto('http://localhost:5173/#/panelx/list/QC_TC_IN', { timeout: 40000 })
await sleep(8000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await sleep(400)
} catch (e) { console.log('restore skip: ' + e.message) }

console.log('PAGE:', JSON.stringify(await page.evaluate(() => {
  const txt = (el) => (el ? (el.innerText || '').replace(/\s+/g, ' ').trim() : '')
  const cls = (el) => (el ? el.className.toString().slice(0, 60) : '')
  const clicks = [...document.querySelectorAll('.rail-btn, .doc-rail button, .side-btn, [class*="rail"] button, [class*="side"] button')]
  return {
    hash: location.hash,
    hasSheet: !!document.querySelector('.approval-sheet'),
    hasRail: !!document.querySelector('[class*="rail"]'),
    railClasses: [...new Set([...document.querySelectorAll('[class*="rail"]')].map(cls))].slice(0, 10),
    buttons: [...document.querySelectorAll('button')].map((b) => ({ t: txt(b).replace(/\s+/g, '').slice(0, 12), c: cls(b) })).slice(0, 40),
    railTexts: clicks.map(txt).slice(0, 20),
    tableRows: document.querySelectorAll('.el-table__row').length,
    bodyHead: document.body.innerText.replace(/\s+/g, ' ').slice(0, 400),
  }
}, null), null, 1))
await page.screenshot({ path: shot('round-06-diag.png') })
console.log('DONE')
