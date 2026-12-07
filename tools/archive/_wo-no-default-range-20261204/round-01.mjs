// 生产工单:进入页面不默认选择日期范围(2026-12-04 用户口径)
// 验证:日期范围控件为空、列表按全量取数、行数 > 0
const task = await taskSpace('wo-no-default-range-20261204')
const page = task.page('p1')
page.on('console', (m) => { if (m.type() === 'error') console.log('[console.error] ' + m.text()) })
page.on('pageerror', (e) => console.log('[pageerror] ' + e.message))

await page.goto('http://localhost:5173/#/prod/plan/workOrderList', { timeout: 40000 })
await page.waitForTimeout(6000)

// 会话过期则自动登录
if (await page.evaluate(() => !!document.querySelector('input[placeholder*="密码"]'))) {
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
  await page.goto('http://localhost:5173/#/prod/plan/workOrderList', { timeout: 40000 })
  await page.waitForTimeout(8000)
}

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }

const info = await page.evaluate(() => {
  const q = document.querySelector('.wol-query')
  const inputs = q ? [...q.querySelectorAll('.el-date-editor input')].map((i) => i.value) : []
  const cnt = (document.querySelector('.wol-count')?.textContent || '').replace(/\s+/g, ' ').trim()
  const rows = document.querySelectorAll('.el-table__body-wrapper tbody tr').length
  const empty = (document.querySelector('.el-table__empty-text')?.textContent || '').trim()
  return { hash: location.hash, dateInputs: inputs, count: cnt, renderedRows: rows, emptyText: empty }
})
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-no-default-range-20261204/round-01.png' })
await task.finish({ keep: [] })
