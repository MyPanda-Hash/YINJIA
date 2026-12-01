// round-07:纯翻页实测(不勾选)1→2→3 页内容确实换,序号跟着走;再在某一页勾一张看锁与已选
const task = await taskSpace('merge-pick-paging-20261202')
const page = task.page('p1')

const read = () => page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')]
    .find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  if (!dlg) return { dialog: false }
  const active = dlg.querySelector('.el-pager li.is-active')
  const btnNext = dlg.querySelector('.btn-next')
  const rows = [...dlg.querySelectorAll('.el-table__body tbody tr')]
  return {
    page: active ? (active.textContent || '').trim() : null,
    pages: [...dlg.querySelectorAll('.el-pager li')].map((li) => (li.textContent || '').trim()).filter(Boolean),
    sum: ((dlg.querySelector('.mpd-sum') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
    picked: ((dlg.closest('.el-dialog') || dlg).querySelector('.mpd-picked') || {}).textContent?.replace(/\s+/g, ' ').trim() || '',
    lock: ((dlg.querySelector('.mpd-lock') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
    nextDisabled: btnNext ? (btnNext.classList.contains('is-disabled') || btnNext.disabled) : null,
    seq: rows.slice(0, 2).map((tr) => ((tr.children[1] || {}).textContent || '').trim()),
    docs: rows.map((tr) => ((tr.children[2] || {}).textContent || '').trim()).filter(Boolean).slice(0, 3),
  }
})
const click = (sel) => page.evaluate((s) => {
  const dlg = [...document.querySelectorAll('.el-dialog')]
    .find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  const el = dlg.querySelector(s)
  if (el && !el.classList.contains('is-disabled')) { el.click(); return true }
  return false
}, sel)

// 1) 重新开一次窗(清掉上一轮勾选与供应商锁)
await page.evaluate(() => {
  const btns = [...document.querySelectorAll('.el-dialog__headerbtn')].filter((b) => b.offsetParent !== null)
  btns.forEach((b) => b.click())
})
await page.waitForTimeout(1200)
await page.evaluate(() => {
  const groups = [...document.querySelectorAll('.tb-group')]
  const g = groups.find((el) => ((el.querySelector('.act-name') || {}).textContent || '').trim() === '生单')
  const c = g && g.querySelector('.tb-caret')
  if (c) c.click()
})
await page.waitForTimeout(800)
await page.evaluate(() => {
  const t = [...document.querySelectorAll('.tb-menu .ctx-item')].find((el) => (el.textContent || '').trim() === '合单生单')
  if (t) t.click()
})
await page.waitForTimeout(5000)

const shots = []
shots.push({ step: 'p1', ...(await read()) })
for (const step of ['p2', 'p3']) {
  await click('.btn-next')
  await page.waitForTimeout(3500)
  shots.push({ step, ...(await read()) })
}
// 回到第 2 页再勾一张(此时无供应商锁)
await click('.btn-prev')
await page.waitForTimeout(3500)
const back2 = await read()
const pickedNo = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')]
    .find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  const row = dlg.querySelector('.el-table__body tbody tr')
  const no = ((row.children[2] || {}).textContent || '').trim()
  row.querySelector('.el-checkbox__inner').click()
  return no
})
await page.waitForTimeout(5000)
const afterPick = await read()

console.log(JSON.stringify({ shots, back2, pickedNo, afterPick }, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-paging-20261202/round-07.png' })
