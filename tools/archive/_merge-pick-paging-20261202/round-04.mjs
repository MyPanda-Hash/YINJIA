// round-04:先选一张**已审核**的采购订单(生单按钮才可用)→ 生单▼ → 合单生单 → 读分页条
const task = await taskSpace('merge-pick-paging-20261202')
const page = task.page('p1')

// 1) 点第一张「已审核」的行
const picked = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('tr')]
    .filter((tr) => /已审核/.test(tr.textContent || '') && /\d{4}-\d{2}-\d{2}/.test(tr.textContent || ''))
  if (!rows.length) return { ok: false, why: 'no audited row' }
  const tr = rows[0]
  const td = tr.querySelector('td')
  if (td) td.click()
  tr.click()
  return { ok: true, row: (tr.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80) }
})
await page.waitForTimeout(1500)

// 2) 点「生单 ▼」
const genClicked = await page.evaluate(() => {
  const spans = [...document.querySelectorAll('span.tb-main, span.act-name')]
  const gen = spans.find((s) => (s.textContent || '').trim() === '生单')
  if (!gen) return { ok: false }
  const target = gen.closest('.tb-main') || gen
  const disabled = (target.className || '').includes('disabled')
  target.click()
  return { ok: true, disabled, cls: target.className }
})
await page.waitForTimeout(1200)

// 3) 点下拉里的「合单生单」
const mergeClicked = await page.evaluate(() => {
  const items = [...document.querySelectorAll('.el-dropdown-menu__item')]
  const t = items.find((el) => /合单生单/.test(el.textContent || ''))
  if (!t) return { ok: false, vis: items.map((el) => (el.textContent || '').trim()) }
  t.click()
  return { ok: true }
})
await page.waitForTimeout(5000)

const state = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')]
    .find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  if (!dlg) {
    return {
      dialog: false,
      titles: [...document.querySelectorAll('.el-dialog')].map((d) => (d.querySelector('.el-dialog__title') || {}).textContent || ''),
      msg: [...document.querySelectorAll('.el-message')].map((m) => (m.textContent || '').trim()),
    }
  }
  const pag = dlg.querySelector('.el-pagination')
  const nums = [...dlg.querySelectorAll('.el-pager li')].map((li) => (li.textContent || '').trim())
  const btnNext = dlg.querySelector('.btn-next')
  const btnPrev = dlg.querySelector('.btn-prev')
  return {
    dialog: true,
    hasPagination: !!pag,
    pagerNums: nums,
    sum: ((dlg.querySelector('.mpd-sum') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
    nextDisabled: btnNext ? (btnNext.classList.contains('is-disabled') || btnNext.disabled) : null,
    prevDisabled: btnPrev ? (btnPrev.classList.contains('is-disabled') || btnPrev.disabled) : null,
    hasJumper: !!dlg.querySelector('.el-pagination__jump'),
    bodyRows: dlg.querySelectorAll('.el-table__body tbody tr').length,
    docNos: [...dlg.querySelectorAll('.el-table__body tbody tr')]
      .map((tr) => ((tr.children[2] || {}).textContent || '').trim())
      .filter(Boolean).slice(0, 6),
  }
})
console.log(JSON.stringify({ picked, genClicked, mergeClicked, state }, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-paging-20261202/round-04.png' })
