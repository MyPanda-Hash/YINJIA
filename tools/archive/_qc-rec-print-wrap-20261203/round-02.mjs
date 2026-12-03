// round-02: 找一张草稿(可编辑)的检验数据记录,量「检验方法」格子是单行 input 还是可换行
const OUT = 'D:/workspace/yinjia/_scratch/ego-qc-rec-print-20261203'
const task = await taskSpace('qc-insp-rec-print-20261203')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_INSP_REC', { timeout: 60000 })
await page.waitForTimeout(4000)

const dump = await page.evaluate(() => {
  const btns = [...document.querySelectorAll('.approval-side button, .approval-side .as-side-btn, .approval-side [class*=btn]')]
    .map((el) => ({ cls: el.className, txt: (el.textContent || '').replace(/\s+/g, ' ').trim() }))
  const inputs = document.querySelectorAll('.qc-rec-sheet .el-input__inner').length
  const teareas = document.querySelectorAll('.qc-rec-sheet .el-textarea__inner').length
  return {
    btns,
    docNo: (document.querySelector('.qr-doclink')?.textContent || '').trim(),
    headerCode: (document.querySelector('.topbar')?.innerText || '').replace(/\s+/g, ' ').slice(0, 80),
    editableInputs: inputs,
    editableTextareas: teareas,
    sideText: (document.querySelector('.approval-side')?.innerText || '').replace(/\s+/g, ' ').slice(0, 400),
  }
})
console.log(JSON.stringify(dump, null, 2))

// 点「下一张」直到出现可编辑控件(草稿),最多 17 张
let found = null
for (let i = 1; i <= 17 && !found; i++) {
  const cur = await page.evaluate(() => {
    const inputs = document.querySelectorAll('.qc-rec-sheet .el-input__inner').length
    const sel = document.querySelector('.qc-rec-sheet .el-select')
    return {
      editable: inputs > 0 || !!sel,
      doc: (document.querySelector('.qr-doclink')?.textContent || '').replace(/\s+/g, ' ').trim(),
      side: (document.querySelector('.approval-side')?.innerText || '').replace(/\s+/g, ' ').slice(0, 60),
      pageIdx: (document.querySelector('.approval-side')?.innerText || '').match(/(\d+)\s*\/\s*(\d+)/)?.[0] || '',
    }
  })
  console.log('page', i, JSON.stringify(cur))
  if (cur.editable) { found = cur; break }
  const clicked = await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.approval-side *')].find((el) => {
      const t = (el.textContent || '').trim()
      return (t === '下一张' || t === '›' || t === '>') && el.children.length <= 1
    })
    if (btn) { btn.click(); return true }
    return false
  })
  if (!clicked) { console.log('no next button'); break }
  await page.waitForTimeout(1800)
}

console.log('FOUND', JSON.stringify(found))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: OUT + '/round-02.png', fullPage: true })
await task.finish({ keep: [] })
