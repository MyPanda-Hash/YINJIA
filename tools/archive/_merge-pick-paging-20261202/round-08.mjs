// round-08:找一家「单据够多(≥20 张)」的供应商,验证跨页勾选保留:
//  第 1 页勾 A → 供应商锁死 → 翻到第 2 页勾 B → 翻回第 1 页:已选 2 张、两处勾都在
const task = await taskSpace('merge-pick-paging-20261202')
const page = task.page('p1')

const read = () => page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')]
    .find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  if (!dlg) return { dialog: false }
  const active = dlg.querySelector('.el-pager li.is-active')
  const next = dlg.querySelector('.btn-next')
  const prev = dlg.querySelector('.btn-prev')
  const rows = [...dlg.querySelectorAll('.el-table__body tbody tr')]
  const shell = dlg.closest('.el-dialog') || dlg
  return {
    page: active ? (active.textContent || '').trim() : null,
    pages: [...dlg.querySelectorAll('.el-pager li')].map((li) => (li.textContent || '').trim()).filter(Boolean),
    sum: ((dlg.querySelector('.mpd-sum') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
    picked: ((shell.querySelector('.mpd-picked') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
    checked: dlg.querySelectorAll('.el-table__body .el-checkbox.is-checked').length,
    lock: ((dlg.querySelector('.mpd-lock') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
    nextDisabled: next ? (next.classList.contains('is-disabled') || next.disabled) : null,
    prevDisabled: prev ? (prev.classList.contains('is-disabled') || prev.disabled) : null,
    docs: rows.map((tr) => ((tr.children[2] || {}).textContent || '').trim()).filter(Boolean).slice(0, 2),
  }
})

const reopen = async () => {
  await page.evaluate(() => {
    [...document.querySelectorAll('.el-dialog__headerbtn')].filter((b) => b.offsetParent !== null).forEach((b) => b.click())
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
}

const pickRow = (idx) => page.evaluate((i) => {
  const dlg = [...document.querySelectorAll('.el-dialog')]
    .find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  const rows = [...dlg.querySelectorAll('.el-table__body tbody tr')]
  const tr = rows[i] || rows[0]
  const no = ((tr.children[2] || {}).textContent || '').trim()
  tr.querySelector('.el-checkbox__inner').click()
  return { ok: true, no }
}, idx)
const nav = (cls) => page.evaluate((c) => {
  const dlg = [...document.querySelectorAll('.el-dialog')]
    .find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  const b = dlg.querySelector(c)
  if (b && !b.classList.contains('is-disabled')) { b.click(); return true }
  return false
}, cls)
const clearLock = () => page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')]
    .find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  const b = dlg.querySelector('.mpd-lock button')
  if (b) { b.click(); return true }
  return false
})

const attempts = []
let done = null
await reopen()
for (let i = 0; i < 6; i++) {
  const a = await pickRow(i)
  await page.waitForTimeout(5000)
  const s1 = await read()
  attempts.push({ i, no: a.no, lock: s1.lock, pageCount: s1.pages.length, page: s1.page, sum: s1.sum, picked: s1.picked })
  if (!s1.nextDisabled) {
    await nav('.btn-next')
    await page.waitForTimeout(4000)
    const s2 = await read()
    const b = await pickRow(1)
    await page.waitForTimeout(1500)
    const s3 = await read()
    await nav('.btn-prev')
    await page.waitForTimeout(4000)
    const s4 = await read()
    done = { pickedA: a, s1, s2, pickedB: b, s3, backToPage1: s4 }
    break
  }
  await clearLock()
  await page.waitForTimeout(4500)
}
console.log(JSON.stringify({ attempts, done }, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-paging-20261202/round-08.png' })
