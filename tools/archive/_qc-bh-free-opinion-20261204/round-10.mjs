const task = await taskSpace('qc-bh-note-20261204')
const page = task.page('p1')
const clicked = await page.evaluate(() => {
  const el = [...document.querySelectorAll('.as-side-btn')].find((e) => (e.innerText || '').trim() === '单据预览')
  if (!el) return 'no 单据预览'
  el.click()
  return 'clicked'
})
console.log(clicked)
await page.waitForTimeout(4000)
const info = await page.evaluate(() => {
  const dlg = document.querySelector('.el-dialog, .el-overlay-dialog')
  const sheets = [...document.querySelectorAll('.approval-sheet')]
  const ro = sheets.filter((s) => !s.querySelector('textarea'))
  const target = ro[ro.length - 1] || sheets[sheets.length - 1]
  const secs = target ? [...target.querySelectorAll('.q-section')].map((s) => (s.textContent || '').replace(/\s+/g, ' ').trim()) : []
  const fn = target ? target.querySelector('.q-free-note') : null
  return {
    hasDialog: !!dlg,
    dialogs: [...document.querySelectorAll('.el-dialog')].map((d) => (d.querySelector('.el-dialog__title') || {}).textContent),
    sheetCount: sheets.length,
    romCount: ro.length,
    sec4: secs.find((t) => t.includes('四．不合格品处理意见')) || null,
    freeHtml: fn ? fn.outerHTML.slice(0, 600) : null,
    freeText: fn ? (fn.innerText || '').trim() : null,
  }
})
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/qc-bh-note-20261204/round-10-preview.png' })
