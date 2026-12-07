const task = await taskSpace('wo-no-default-range-20261204')
const page = await task.newPage()
await page.goto('http://127.0.0.1:8090/?r=' + Date.now() + '#/prod/plan/workOrderList', { timeout: 45000 })
await page.waitForTimeout(9000)
const snap = () => page.evaluate(() => ({
  rows: document.querySelectorAll('.el-table__body-wrapper tbody tr.el-table__row').length,
  total: (document.querySelector('.el-pagination__total')?.textContent || '').trim(),
  active: (document.querySelector('.el-pager li.is-active')?.textContent || '').trim(),
  dateCells: document.querySelectorAll('.dp-plan, .dp-out-fill').length,
}))
console.log('进入: ' + JSON.stringify(await snap()))

// 翻到第 3 页
await page.evaluate(() => [...document.querySelectorAll('.el-pager li.number')].find((li) => li.textContent.trim() === '3')?.click())
await page.waitForTimeout(2000)
console.log('第 3 页: ' + JSON.stringify(await snap()))

// 筛选「未完工」→ 应回第 1 页 + 总数变化
await page.click('.wol-filter-btn')
await page.waitForTimeout(600)
await page.evaluate(() => {
  const rb = [...document.querySelectorAll('.wol-filter-pop .el-radio-button')].find((e) => (e.textContent || '').trim() === '未完工')
  rb?.querySelector('input')?.click()
})
await page.waitForTimeout(2000)
console.log('筛选未完工: ' + JSON.stringify(await snap()))
console.log('筛选按钮文案: ' + await page.evaluate(() => (document.querySelector('.wol-filter-btn')?.textContent || '').replace(/\s+/g, ' ').trim()))

// 点一个日期格 → 应出现输入框(格子模型可用),Esc 取消
const cellClicked = await page.evaluate(() => {
  const cell = document.querySelector('.dp-plan')
  if (!cell) return false
  cell.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }))
  return true
})
await page.waitForTimeout(800)
console.log('点日期格: ' + cellClicked + ' → 输入框数量 ' + await page.evaluate(() => document.querySelectorAll('.dp-input').length))
await page.evaluate(() => document.querySelector('.dp-input input')?.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', bubbles: true })))
await page.waitForTimeout(500)
console.log('Esc 后输入框数量 ' + await page.evaluate(() => document.querySelectorAll('.dp-input').length))

// 清空筛选回全量
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.wol-filter-pop .el-button')].find((b) => (b.textContent || '').includes('清空筛选'))
  btn?.click()
})
await page.waitForTimeout(2000)
console.log('清空筛选: ' + JSON.stringify(await snap()))
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-no-default-range-20261204/round-21-filter.png' })
await task.finish({ keep: [] })
