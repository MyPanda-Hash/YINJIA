const task = await taskSpace('prodinfo-spec-carry-20261210')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/RD_PROD_INFO', { timeout: 30000 })
await page.waitForTimeout(3500)
try { const w = await page.cdp('Browser.getWindowForTarget', {}); if (w?.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } }); await page.waitForTimeout(400) } catch (e) {}

const r1 = await page.evaluate(async () => {
  const t = [...document.querySelectorAll('table.rs-t')].find((x) => (x.textContent || '').includes('尺寸规格'))
  const tas = [...t.querySelectorAll('textarea')]
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }
  tas[0].focus()
  setVal(tas[0], 'YJ-KBL-012')
  await new Promise((r) => setTimeout(r, 400))
  // 显式补发 change（脚本改值不会让浏览器自己标脏，@change 在真实键盘输入+失焦才会出）
  tas[0].dispatchEvent(new Event('change', { bubbles: true }))
  tas[0].blur()
  await new Promise((r) => setTimeout(r, 3000))
  return { values: tas.map((x) => x.value) }
})
console.log('手填物料编号 YJ-KBL-012 + change =>', JSON.stringify(r1))
await page.waitForTimeout(300)
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/spec-carry-20261210/04-typed-code-change.png' })
