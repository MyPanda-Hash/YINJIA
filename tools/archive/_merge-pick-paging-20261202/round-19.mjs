// round-19:8090(jar 内 static)确认「状态列按行」也生效 —— 取 YJ-20261024-03(3 行已完成 + 2 行可加入)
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
  const inp = dlg.querySelector('input[placeholder*="关键字"]')
  const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  s.call(inp, 'YJ-20261024-03')
  inp.dispatchEvent(new Event('input', { bubbles: true }))
  inp.dispatchEvent(new Event('keyup', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }))
  return { dialog: true }
})
await page.waitForTimeout(6000)
const rows = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll('.el-dialog')].find((d) => d.offsetParent !== null && /选择采购订单/.test(d.textContent || ''))
  if (!dlg) return { dialog: false }
  const trs = [...dlg.querySelectorAll('.el-table__body tbody tr')]
  return {
    dialog: true,
    sum: ((dlg.querySelector('.mpd-sum') || {}).textContent || '').replace(/\s+/g, ' ').trim(),
    lines: trs.map((tr) => {
      const tds = [...tr.children]
      const texts = tds.map((td) => (td.textContent || '').replace(/\s+/g, ' ').trim())
      const tail = texts.slice(-8)
      return { 行号: tail[0], 物料编码: tail[1], 剩余: tail[6], 状态: tail[7], rowspan: tds[tds.length - 1].getAttribute('rowspan') }
    }),
  }
})
console.log(JSON.stringify({ state, rows }, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'C:/Users/Lenovo/ego/merge-pick-paging-20261202/round-19.png' })
