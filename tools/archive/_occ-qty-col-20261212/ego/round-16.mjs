const task = await taskSpace('yj-occ-col-20261212')
const page = task.page('p1')

// 双击第一行(物料编码格)→ 应弹「占用单据」
await page.dblclick('loc=css:.el-dialog .el-table__body-wrapper tbody tr:nth-child(1) td:nth-child(3)', { label: '双击明细行看占用单据' })
await page.waitForTimeout(2500)

const out = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const ds = [...document.querySelectorAll('.el-dialog')]
  const occ = ds.find((d) => txt(d.querySelector('.el-dialog__title')) === '占用单据')
  return {
    titles: ds.map((d) => txt(d.querySelector('.el-dialog__title'))),
    occ: occ ? {
      sub: txt(occ.querySelector('.odd-sub')),
      items: [...occ.querySelectorAll('.odd-item')].map((i) => txt(i)),
      tip: txt(occ.querySelector('.odd-tip')),
    } : null,
  }
})
console.log(JSON.stringify(out, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) {}
await page.screenshot({ path: 'C:/Users/Lenovo/ego/yj-occ-col-20261212/round-16-occ-dialog.png' })
