// round-10:跨页勾选保留(每步都打日志,空表自动等)
const task = await taskSpace('merge-pick-paging-20261202')
const page = task.page('p1')
const log = (...a) => console.log(...a)

const read = () => page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')]
    .find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  if (!dlg) return { dialog: false }
  const shell = dlg.closest('.el-dialog') || dlg
  const active = dlg.querySelector('.el-pager li.is-active')
  const next = dlg.querySelector('.btn-next')
  const prev = dlg.querySelector('.btn-prev')
  const rows = [...dlg.querySelectorAll('.el-table__body tbody tr')]
  return {
    page: active ? (active.textContent || '').trim() : null,
    pageCount: [...dlg.querySelectorAll('.el-pager li')].length,
    sum: ((dlg.querySelector('.mpd-sum') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
    picked: ((shell.querySelector('.mpd-picked') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
    checked: dlg.querySelectorAll('.el-table__body .el-checkbox.is-checked').length,
    lock: ((dlg.querySelector('.mpd-lock') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
    nextDisabled: next ? (next.classList.contains('is-disabled') || next.disabled) : null,
    prevDisabled: prev ? (prev.classList.contains('is-disabled') || prev.disabled) : null,
    n: rows.length,
    docs: rows.map((tr) => ((tr.children[2] || {}).textContent || '').trim()).filter(Boolean).slice(0, 2),
  }
})

const pickRow = async (idx) => {
  for (let k = 0; k < 8; k++) {
    const r = await page.evaluate((i) => {
      const dlg = [...document.querySelectorAll('.el-dialog')]
        .find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
      if (!dlg) return { ok: false, why: 'no dialog' }
      const rows = [...dlg.querySelectorAll('.el-table__body tbody tr')]
      if (!rows.length) return { ok: false, why: 'empty' }
      const tr = rows[i] || rows[0]
      const no = ((tr.children[2] || {}).textContent || '').trim()
      const box = tr.querySelector('.el-checkbox__inner')
      if (!box) return { ok: false, why: 'no box' }
      box.click()
      return { ok: true, no }
    }, idx)
    if (r.ok) return r
    await page.waitForTimeout(1500)
  }
  return { ok: false, why: 'giveup' }
}
const nav = (cls) => page.evaluate((c) => {
  const dlg = [...document.querySelectorAll('.el-dialog')]
    .find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  const b = dlg && dlg.querySelector(c)
  if (b && !b.classList.contains('is-disabled')) { b.click(); return true }
  return false
}, cls)
const clearLock = () => page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')]
    .find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  const b = dlg && dlg.querySelector('.mpd-lock button')
  if (b) { b.click(); return true }
  return false
})

log('start:', JSON.stringify(await read()))
let done = null
for (let i = 0; i < 6; i++) {
  const a = await pickRow(i)
  await page.waitForTimeout(5000)
  const s1 = await read()
  log('attempt', i, JSON.stringify({ a, s1 }))
  if (!s1.nextDisabled) {
    await nav('.btn-next')
    await page.waitForTimeout(4000)
    const s2 = await read()
    log('page2:', JSON.stringify(s2))
    const b = await pickRow(1)
    await page.waitForTimeout(2000)
    const s3 = await read()
    log('afterPickB:', JSON.stringify({ b, s3 }))
    await nav('.btn-prev')
    await page.waitForTimeout(4000)
    const s4 = await read()
    log('backToPage1:', JSON.stringify(s4))
    done = true
    break
  }
  await clearLock()
  await page.waitForTimeout(4500)
}
log('done:', done)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-paging-20261202/round-10.png' })
