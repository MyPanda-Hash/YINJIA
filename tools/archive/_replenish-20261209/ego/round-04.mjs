// round-04:确认原单 GD-2026-12-0017#1 在补工单存在后可以正常结案(不再报「未入库完成」)
const task = await taskSpace('replenish-wo-20261209')
const page = task.page('p1')
await page.waitForTimeout(500)

// 先清掉可能残留的勾选
await page.evaluate(() => {
  document.querySelectorAll('.el-table__body .el-checkbox.is-checked').forEach((c) => c.click())
})
await page.waitForTimeout(500)

// 勾第二行(原单 0017;第一行是新建的 0018)
await page.evaluate(() => {
  const trs = [...document.querySelectorAll('.wol-table .el-table__body tr')]
  trs[1]?.click()
})
await page.waitForTimeout(500)

const checked = await page.evaluate(() => {
  const txt = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim()
  return [...document.querySelectorAll('.wol-table .el-table__body tr')]
    .filter((tr) => tr.querySelector('.el-checkbox.is-checked'))
    .map((tr) => txt(tr).slice(0, 40))
})

const opened = await page.evaluate(() => {
  const b = [...document.querySelectorAll('.wol-btns button')].find((x) => (x.textContent || '').trim() === '结案')
  if (!b) return false
  b.click()
  return true
})
await page.waitForTimeout(1000)
const confirmed = await page.evaluate(() => {
  const box = [...document.querySelectorAll('.el-message-box')].find((b) => b.offsetParent !== null)
  if (!box) return false
  const btn = [...box.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '确认')
  if (!btn) return false
  btn.click()
  return true
})
await page.waitForTimeout(3000)

const after = await page.evaluate(() => {
  const txt = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim()
  const tr = [...document.querySelectorAll('.wol-table .el-table__body tr')][1]
  return {
    msg: [...document.querySelectorAll('.el-message')].map(txt).join(' | '),
    row2: tr ? txt(tr).slice(0, 160) : '',
  }
})
console.log(JSON.stringify({ checked, opened, confirmed, after }, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/tools/archive/_replenish-20261209/ego/round-04-closed.png' })
