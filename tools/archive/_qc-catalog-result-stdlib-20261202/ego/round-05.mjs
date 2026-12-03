// 轮 05:只看弹窗下拉真实渲染(不依赖接口探测)
const task = await taskSpace('qc-catalog-result-20261202')
const page = task.page('p1')
const out = {}
await page.goto('http://localhost:5173/#/panelx/list/QC_CATALOG', { timeout: 40000 })
await page.waitForTimeout(3500)
const w = await page.cdp('Browser.getWindowForTarget', {})
if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
await page.waitForTimeout(300)

await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.cs-act')].find((b) => (b.textContent || '').includes('完成检验'))
  if (btn) btn.click()
})
await page.waitForTimeout(1500)
out.before = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => (d.textContent || '').includes('完成检验'))
  const sel = dlg && dlg.querySelector('.el-select')
  return {
    hasDialog: !!dlg,
    selHTML: sel ? sel.outerHTML.slice(0, 600) : '(no .el-select)',
  }
})

// 用真实鼠标点选择器(Element Plus 2.9: .el-select__wrapper)
const box = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => (d.textContent || '').includes('完成检验'))
  const wrap = dlg && (dlg.querySelector('.el-select__wrapper') || dlg.querySelector('.el-select'))
  if (!wrap) return null
  wrap.scrollIntoView({ block: 'center' })
  const r = wrap.getBoundingClientRect()
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
})
if (box) await page.mouse.click(box.x, box.y)
await page.waitForTimeout(1200)
out.after = await page.evaluate(() => {
  const lists = [...document.querySelectorAll('.el-select-dropdown')]
  return {
    dropdownCount: lists.length,
    lists: lists.map((l) => ({
      visible: l.offsetParent !== null,
      items: [...l.querySelectorAll('.el-select-dropdown__item')].map((i) => (i.textContent || '').trim()),
      emptyText: (l.querySelector('.el-select-dropdown__empty') || {}).textContent || '',
    })),
  }
})
await page.screenshot({ path: 'C:/Users/Lenovo/ego/qc-catalog-result-20261202/r05-01-dropdown.png' })
console.log(JSON.stringify(out, null, 2))
await task.finish({ keep: [] })
