// round-03:在已打开的补工单弹窗里确认提交(建一张新工单),读回执
const task = await taskSpace('replenish-wo-20261209')
const page = task.page('p1')
await page.waitForTimeout(500)

const before = await page.evaluate(() => {
  const txt = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim()
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => txt(d).includes('补工单') && d.offsetParent !== null)
  return { dialog: !!dlg, text: dlg ? txt(dlg) : '' }
})

// 勾「建单后同时结案原工单」前先不勾:先验证原单结案按钮能被补产口径放行
const submitted = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => (d.textContent || '').includes('补工单') && d.offsetParent !== null)
  if (!dlg) return false
  const btn = [...dlg.querySelectorAll('.el-dialog__footer button')].find((b) => (b.textContent || '').includes('确认补工单'))
  if (!btn) return false
  btn.click()
  return true
})
await page.waitForTimeout(1200)

// ElMessageBox 二次确认
const confirmed = await page.evaluate(() => {
  const box = [...document.querySelectorAll('.el-message-box')].find((b) => b.offsetParent !== null)
  if (!box) return false
  const btn = [...box.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '确认')
  if (!btn) return false
  btn.click()
  return true
})
await page.waitForTimeout(3500)

const after = await page.evaluate(() => {
  const txt = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    msg: [...document.querySelectorAll('.el-message')].map(txt).join(' | '),
    dialogOpen: [...document.querySelectorAll('.el-dialog')].some((d) => txt(d).includes('补工单') && d.offsetParent !== null),
    firstRows: [...document.querySelectorAll('.wol-table .el-table__body tr')].slice(0, 3).map((tr) => txt(tr).slice(0, 140)),
  }
})
console.log(JSON.stringify({ before, submitted, confirmed, after }, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/tools/archive/_replenish-20261209/ego/round-03-created.png' })
