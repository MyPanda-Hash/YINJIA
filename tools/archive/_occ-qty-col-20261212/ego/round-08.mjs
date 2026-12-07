const task = await taskSpace('yj-occ-col-20261212')
const page = task.page('p1')

const out = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const dlg = document.querySelector('.el-dialog')
  if (!dlg) return { err: 'no dialog' }
  const tables = [...dlg.querySelectorAll('.el-table')]
  return {
    title: txt(dlg.querySelector('.el-dialog__title')),
    headers: tables.map((t) => [...t.querySelectorAll('.el-table__header th')].map((th) => txt(th))),
    rows: tables.map((t) => [...t.querySelectorAll('.el-table__body-wrapper tbody tr')].map((tr) => {
      const cells = [...tr.querySelectorAll('td')].map((td) => txt(td))
      const tag = tr.querySelector('.el-tag')
      return { tip: tag ? (tag.getAttribute('title') || '') : '', cells: cells.slice(0, 20) }
    })),
  }
})
console.log(JSON.stringify(out, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip') }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/yj-occ-col-20261212/round-08-dialog.png' })
