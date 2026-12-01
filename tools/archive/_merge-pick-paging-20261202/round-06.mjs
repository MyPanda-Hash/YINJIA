// round-06:翻页实测 —— 勾第 1 页一张 → 下一页 → 勾选还在、页码/内容变了;再翻回上一页
const task = await taskSpace('merge-pick-paging-20261202')
const page = task.page('p1')

const read = () => page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')]
    .find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  if (!dlg) return { dialog: false }
  const active = dlg.querySelector('.el-pager li.is-active')
  const btnNext = dlg.querySelector('.btn-next')
  const btnPrev = dlg.querySelector('.btn-prev')
  const docs = [...dlg.querySelectorAll('.el-table__body tbody tr')]
    .map((tr) => ((tr.children[2] || {}).textContent || '').trim()).filter(Boolean)
  return {
    page: active ? (active.textContent || '').trim() : null,
    pages: [...dlg.querySelectorAll('.el-pager li')].map((li) => (li.textContent || '').trim()).filter(Boolean),
    sum: ((dlg.querySelector('.mpd-sum') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
    picked: ((dlg.parentElement.querySelector('.mpd-picked') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
    checked: dlg.querySelectorAll('.el-table__body .el-checkbox.is-checked').length,
    lock: ((dlg.querySelector('.mpd-lock') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
    nextDisabled: btnNext ? (btnNext.classList.contains('is-disabled') || btnNext.disabled) : null,
    prevDisabled: btnPrev ? (btnPrev.classList.contains('is-disabled') || btnPrev.disabled) : null,
    firstDocs: docs.slice(0, 3),
  }
})

const before = await read()

// 勾第 1 页第一张(点 .el-checkbox__inner,点 label 会 toggle 两次)
const checked = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')]
    .find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  const box = dlg.querySelector('.el-table__body tbody tr .el-checkbox__inner')
  if (!box) return { ok: false }
  box.click()
  return { ok: true }
})
await page.waitForTimeout(5000)   // 勾第一张会按供应商重查
const afterPick = await read()

// 翻到下一页
await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')]
    .find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  const n = dlg.querySelector('.btn-next')
  if (n && !n.classList.contains('is-disabled')) n.click()
})
await page.waitForTimeout(5000)
const page2 = await read()

// 勾第 2 页的一张(跨页选中),再翻回上一页确认两个勾都在
const checked2 = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')]
    .find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  const rows = [...dlg.querySelectorAll('.el-table__body tbody tr')]
  const row = rows.find((tr) => !tr.querySelector('.el-checkbox.is-checked') && tr.querySelector('.el-checkbox__inner'))
  if (!row) return { ok: false }
  const no = ((row.children[2] || {}).textContent || '').trim()
  row.querySelector('.el-checkbox__inner').click()
  return { ok: true, no }
})
await page.waitForTimeout(1500)
const afterPick2 = await read()

await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')]
    .find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  const p = dlg.querySelector('.btn-prev')
  if (p && !p.classList.contains('is-disabled')) p.click()
})
await page.waitForTimeout(4000)
const backTo1 = await read()

console.log(JSON.stringify({ before, checked, afterPick, page2, checked2, afterPick2, backTo1 }, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-paging-20261202/round-06.png' })
