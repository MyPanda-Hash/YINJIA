// round-05:关掉误开的「分批送料」框 → 点「生单」组右侧 ▼(.tb-caret)→ 点「合单生单」→ 读分页条
const task = await taskSpace('merge-pick-paging-20261202')
const page = task.page('p1')

// 1) 关掉所有可见弹窗
const closed = await page.evaluate(() => {
  const btns = [...document.querySelectorAll('.el-dialog__headerbtn')].filter((b) => b.offsetParent !== null)
  btns.forEach((b) => b.click())
  return btns.length
})
await page.waitForTimeout(1200)

// 2) 找「生单」那一组的 ▼
const caret = await page.evaluate(() => {
  const groups = [...document.querySelectorAll('.tb-group')]
  const g = groups.find((el) => ((el.querySelector('.act-name') || {}).textContent || '').trim() === '生单')
  if (!g) return { ok: false, why: 'no 生单 group', names: groups.map((el) => ((el.querySelector('.act-name') || {}).textContent || '').trim()) }
  const c = g.querySelector('.tb-caret')
  if (!c) return { ok: false, why: 'no caret' }
  c.click()
  return { ok: true }
})
await page.waitForTimeout(900)
const menu = await page.evaluate(() => {
  const items = [...document.querySelectorAll('.tb-menu .ctx-item')].map((el) => (el.textContent || '').trim())
  const t = [...document.querySelectorAll('.tb-menu .ctx-item')].find((el) => (el.textContent || '').trim() === '合单生单')
  if (t) t.click()
  return { items, clicked: !!t }
})
await page.waitForTimeout(5000)

const state = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')]
    .find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  if (!dlg) {
    return {
      dialog: false,
      titles: [...document.querySelectorAll('.el-dialog')].filter((d) => d.offsetParent !== null)
        .map((d) => (d.querySelector('.el-dialog__title') || {}).textContent || ''),
      msg: [...document.querySelectorAll('.el-message')].map((m) => (m.textContent || '').trim()),
    }
  }
  const btnNext = dlg.querySelector('.btn-next')
  const btnPrev = dlg.querySelector('.btn-prev')
  return {
    dialog: true,
    hasPagination: !!dlg.querySelector('.el-pagination'),
    pagerNums: [...dlg.querySelectorAll('.el-pager li')].map((li) => (li.textContent || '').trim()),
    sum: ((dlg.querySelector('.mpd-sum') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
    nextDisabled: btnNext ? (btnNext.classList.contains('is-disabled') || btnNext.disabled) : null,
    prevDisabled: btnPrev ? (btnPrev.classList.contains('is-disabled') || btnPrev.disabled) : null,
    hasJumper: !!dlg.querySelector('.el-pagination__jump'),
    bodyRows: dlg.querySelectorAll('.el-table__body tbody tr').length,
    docNos: [...dlg.querySelectorAll('.el-table__body tbody tr')]
      .map((tr) => ((tr.children[2] || {}).textContent || '').trim())
      .filter(Boolean).slice(0, 4),
    pickedText: ((dlg.closest('.el-dialog') || {}).querySelector?.('.mpd-picked') || {}).textContent || '',
  }
})
console.log(JSON.stringify({ closed, caret, menu, state }, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-paging-20261202/round-05.png' })
