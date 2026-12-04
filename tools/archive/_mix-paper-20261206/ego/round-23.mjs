// round-23.mjs — 看一眼「混料物料清单」面板的**表头**:版本号这一格现在有值(V0001)
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/MIX_BOM', { timeout: 60000 })
await page.waitForTimeout(5000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }

const info = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const inputs = [...document.querySelectorAll('input')].map((i) => ({ ph: i.placeholder || '', val: i.value || '' }))
  return {
    hash: location.hash,
    bodyHead: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 300),
    // 表头字段:找 label 含「版本号」的那一行
    versionRow: [...document.querySelectorAll('[class*="form-item"],[class*="header-item"],.el-form-item')]
      .map((el) => txt(el))
      .filter((t) => t.includes('版本号'))
      .slice(0, 4),
    inputs: inputs.filter((i) => i.val).slice(0, 12),
  }
})
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r23-bom-header.png' })
