// round-09:同 round-08,但先把弹窗状态打出来(诊断 reopen)
const task = await taskSpace('merge-pick-paging-20261202')
const page = task.page('p1')

const dlgState = () => page.evaluate(() => {
  const vis = [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null)
  return {
    titles: vis.map((d) => (d.querySelector('.el-dialog__title') || {}).textContent || ''),
    rowsOfPick: (() => {
      const d = vis.find((x) => /选择采购订单/.test(x.textContent || ''))
      return d ? d.querySelectorAll('.el-table__body tbody tr').length : -1
    })(),
    tbMenu: [...document.querySelectorAll('.tb-menu .ctx-item')].map((el) => (el.textContent || '').trim()),
  }
})

const openPick = async () => {
  await page.evaluate(() => {
    const groups = [...document.querySelectorAll('.tb-group')]
    const g = groups.find((el) => ((el.querySelector('.act-name') || {}).textContent || '').trim() === '生单')
    const c = g && g.querySelector('.tb-caret')
    if (c) c.click()
  })
  await page.waitForTimeout(900)
  const clicked = await page.evaluate(() => {
    const t = [...document.querySelectorAll('.tb-menu .ctx-item')].find((el) => (el.textContent || '').trim() === '合单生单')
    if (t) { t.click(); return true }
    return false
  })
  await page.waitForTimeout(5000)
  return clicked
}

// 先关掉残留弹窗
await page.evaluate(() => {
  [...document.querySelectorAll('.el-dialog__headerbtn')].filter((b) => b.offsetParent !== null).forEach((b) => b.click())
})
await page.waitForTimeout(1500)
const before = await dlgState()
const ok = await openPick()
const after = await dlgState()
console.log(JSON.stringify({ before, clicked: ok, after }, null, 2))
