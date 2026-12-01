// round-12:整页翻页 + 跳页(页码 / 跳页输入框)验收,并留证截图
const task = await taskSpace('merge-pick-paging-20261202')
const page = task.page('p1')

const read = () => page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')]
    .find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  if (!dlg) return { dialog: false }
  const shell = dlg.closest('.el-dialog') || dlg
  const active = dlg.querySelector('.el-pager li.is-active')
  const rows = [...dlg.querySelectorAll('.el-table__body tbody tr')]
  return {
    page: active ? (active.textContent || '').trim() : null,
    pagerNums: [...dlg.querySelectorAll('.el-pager li')].map((li) => (li.textContent || '').trim()).filter(Boolean),
    sum: ((dlg.querySelector('.mpd-sum') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
    picked: ((shell.querySelector('.mpd-picked') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
    rows: rows.length,
    seqFirst: rows.length ? ((rows[0].children[1] || {}).textContent || '').trim() : null,
    docs: rows.map((tr) => ((tr.children[2] || {}).textContent || '').trim()).filter(Boolean).slice(0, 2),
  }
})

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
const p1 = await read()

// 点页码「5」
await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')]
    .find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  const li = [...dlg.querySelectorAll('.el-pager li')].find((x) => (x.textContent || '').trim() === '5')
  if (li) li.click()
})
await page.waitForTimeout(4500)
const p5 = await read()

// 跳页输入框:填 60 + 回车
const jumped = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')]
    .find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  const inp = dlg.querySelector('.el-pagination__jump input')
  if (!inp) return { ok: false }
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  s.call(inp, '60')
  inp.dispatchEvent(new Event('input', { bubbles: true }))
  inp.dispatchEvent(new Event('change', { bubbles: true }))
  inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }))
  inp.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }))
  return { ok: true }
})
await page.waitForTimeout(5000)
const p60 = await read()

console.log(JSON.stringify({ p1, p5, jumped, p60 }, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-paging-20261202/round-12.png' })

// 回到第 1 页再截一张(与客户原始截图同一屏)
await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')]
    .find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  const li = [...dlg.querySelectorAll('.el-pager li')].find((x) => (x.textContent || '').trim() === '1')
  if (li) li.click()
})
await page.waitForTimeout(4500)
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-paging-20261202/round-12-page1.png' })
