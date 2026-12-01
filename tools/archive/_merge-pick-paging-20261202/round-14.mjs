// round-14:换成 8090(jar 内 static)确认打包版也带上了翻页修复
const task = await taskSpace('merge-pick-paging-20261202')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/PU_ORDER', { timeout: 30000 })
await page.waitForTimeout(5000)
const needLogin = await page.evaluate(() => !!document.querySelector('input[placeholder*="账号"]'))
if (needLogin) {
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    setVal(ins.find((i) => (i.placeholder || '').includes('账号')), 'admin')
    setVal(ins.find((i) => (i.placeholder || '').includes('密码')), '123456')
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(5000)
  await page.goto('http://127.0.0.1:8090/#/panelx/list/PU_ORDER', { timeout: 30000 })
  await page.waitForTimeout(5000)
}
// 选一张已审核单 → 生单▼ → 合单生单
await page.evaluate(() => {
  const rows = [...document.querySelectorAll('tr')].filter((tr) => /已审核/.test(tr.textContent || '') && /\d{4}-\d{2}-\d{2}/.test(tr.textContent || ''))
  if (rows[0]) { const td = rows[0].querySelector('td'); if (td) td.click() }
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
await page.waitForTimeout(6000)
const state = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  if (!dlg) return { dialog: false }
  const next = dlg.querySelector('.btn-next')
  return {
    dialog: true,
    pagerNums: [...dlg.querySelectorAll('.el-pager li')].map((li) => (li.textContent || '').trim()).filter(Boolean),
    sum: ((dlg.querySelector('.mpd-sum') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
    hasJumper: !!dlg.querySelector('.el-pagination__jump'),
    nextDisabled: next ? (next.classList.contains('is-disabled') || next.disabled) : null,
  }
})
console.log(JSON.stringify({ url: await page.url(), state }, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-paging-20261202/round-14.png' })
