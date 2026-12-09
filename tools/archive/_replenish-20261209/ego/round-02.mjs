// round-02:选中 GD-2026-12-0017#1 → 点「补工单」→ 读弹窗(只预览,不提交)
const task = await taskSpace('replenish-wo-20261209')
const page = task.page('p1')
await page.evaluate(() => { window.scrollTo(0, 0) })
await page.waitForTimeout(300)

// 点第一行(勾选)
const clicked = await page.evaluate(() => {
  const tr = document.querySelector('.wol-table .el-table__body tr')
  if (!tr) return false
  tr.click()
  return true
})
await page.waitForTimeout(800)

// 点「补工单」
const opened = await page.evaluate(() => {
  const b = [...document.querySelectorAll('.wol-btns button')].find((x) => (x.textContent || '').trim() === '补工单')
  if (!b) return false
  b.click()
  return true
})
await page.waitForTimeout(2000)

const info = await page.evaluate(() => {
  const txt = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim()
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => txt(d).includes('补工单') && d.offsetParent !== null)
  return {
    dialogFound: !!dlg,
    text: dlg ? txt(dlg) : '',
    footer: dlg ? [...dlg.querySelectorAll('.el-dialog__footer button')].map(txt) : [],
  }
})
console.log(JSON.stringify({ clicked, opened, ...info }, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/tools/archive/_replenish-20261209/ego/round-02-dialog.png' })
