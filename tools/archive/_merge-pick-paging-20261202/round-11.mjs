// round-11:验收(改完后)——
//  A) 无勾选翻页:第 1/2/3 页内容不同、页码跟着走、分页条有跳页
//  B) 锁一家"有页但下一页是空页"的供应商(深圳市旭泰):点下一页不应停在空表上,应收窄页数/回到有内容的页
const task = await taskSpace('merge-pick-paging-20261202')
const page = task.page('p1')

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
    pagerNums: [...dlg.querySelectorAll('.el-pager li')].map((li) => (li.textContent || '').trim()).filter(Boolean),
    sum: ((dlg.querySelector('.mpd-sum') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
    picked: ((shell.querySelector('.mpd-picked') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
    checked: dlg.querySelectorAll('.el-table__body .el-checkbox.is-checked').length,
    lock: ((dlg.querySelector('.mpd-lock') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
    nextDisabled: next ? (next.classList.contains('is-disabled') || next.disabled) : null,
    prevDisabled: prev ? (prev.classList.contains('is-disabled') || prev.disabled) : null,
    hasJumper: !!dlg.querySelector('.el-pagination__jump'),
    rows: rows.length,
    docs: rows.map((tr) => ((tr.children[2] || {}).textContent || '').trim()).filter(Boolean).slice(0, 3),
  }
})
const nav = (cls) => page.evaluate((c) => {
  const dlg = [...document.querySelectorAll('.el-dialog')]
    .find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  const b = dlg && dlg.querySelector(c)
  if (b && !b.classList.contains('is-disabled')) { b.click(); return true }
  return false
}, cls)
const pickRow = (idx) => page.evaluate((i) => {
  const dlg = [...document.querySelectorAll('.el-dialog')]
    .find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  const rows = [...dlg.querySelectorAll('.el-table__body tbody tr')]
  if (!rows.length) return { ok: false }
  const tr = rows[i] || rows[0]
  const no = ((tr.children[2] || {}).textContent || '').trim()
  const box = tr.querySelector('.el-checkbox__inner')
  if (!box) return { ok: false }
  box.click()
  return { ok: true, no }
}, idx)

// 重新开窗
await page.evaluate(() => {
  [...document.querySelectorAll('.el-dialog__headerbtn')].filter((b) => b.offsetParent !== null).forEach((b) => b.click())
})
await page.waitForTimeout(1500)
await page.evaluate(() => {
  const groups = [...document.querySelectorAll('.tb-group')]
  const g = groups.find((el) => ((el.querySelector('.act-name') || {}).textContent || '').trim() === '生单')
  const c = g && g.querySelector('.tb-caret')
  if (c) c.click()
})
await page.waitForTimeout(900)
await page.evaluate(() => {
  const t = [...document.querySelectorAll('.tb-menu .ctx-item')].find((el) => (el.textContent || '').trim() === '合单生单')
  if (t) t.click()
})
await page.waitForTimeout(5000)

// A) 翻 3 页
const A = []
A.push({ step: 'p1', ...(await read()) })
for (const s of ['p2', 'p3']) {
  await nav('.btn-next')
  await page.waitForTimeout(4000)
  A.push({ step: s, ...(await read()) })
}
await nav('.btn-prev')
await page.waitForTimeout(4000)
A.push({ step: 'back-p2', ...(await read()) })

// B) 回到第 1 页勾「深圳市旭泰」那张(上一轮实测第 2 行),再看下一页是否被空页卡住
await nav('.btn-prev')
await page.waitForTimeout(4000)
const pickedB = await pickRow(1)
await page.waitForTimeout(5500)
const B1 = await read()
await nav('.btn-next')
await page.waitForTimeout(5500)
const B2 = await read()

console.log(JSON.stringify({ A, pickedB, B1, B2 }, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-paging-20261202/round-11.png' })
