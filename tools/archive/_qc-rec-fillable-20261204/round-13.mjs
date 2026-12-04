// round-13: 非法数量(送检1/合格1/不合格111)时点「保存」，看后端到底拦不拦
const OUT = 'D:/workspace/yinjia/_scratch/ego-selinsp-fill-20261204'
const task = await taskSpace('selinsp-fill-20261204')
const page = task.page('p1')

await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC?docNo=ZZJY-2026-12-0002', { timeout: 60000 })
await page.waitForTimeout(8000)

const H = '.qc-rec-sheet .qr-head-table'
for (const [sel, v] of [
  [H + ' tbody tr:nth-child(3) td:nth-child(4)', '1'],
  [H + ' tbody tr:nth-child(4) td:nth-child(2)', '1'],
  [H + ' tbody tr:nth-child(4) td:nth-child(4)', '111'],
]) {
  await page.click(sel, { timeout: 5000 })
  await page.waitForTimeout(150)
  await page.keyboard.press('Control+A')
  await page.keyboard.type(v, { delay: 40 })
  await page.waitForTimeout(150)
}
const before = await page.evaluate(() => {
  const s = document.querySelector('.qc-rec-sheet'); const i = s && s.__vueParentComponent
  return { 送检: i?.props.head['送检数量'], 合格: i?.props.head['合格数量'], 不合格: i?.props.head['不合格数量'] }
})
console.log('BEFORE_SAVE', JSON.stringify(before))

// 关掉当前飘着的提示，免得干扰判断
await page.evaluate(() => document.querySelectorAll('.el-message').forEach((e) => e.remove()))

await page.evaluate(() => {
  const b = [...document.querySelectorAll('.approval-side .as-side-btn')].find((el) => (el.textContent || '').trim() === '保存')
  if (b) b.click()
})
await page.waitForTimeout(6000)
const after = await page.evaluate(() => ({
  msgs: [...document.querySelectorAll('.el-message, .el-message-box__message, .el-notification__content')].map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim()),
  status: (() => { const s = document.querySelector('.qc-rec-sheet'); const i = s && s.__vueParentComponent; return i?.props.head['单据状态'] })(),
}))
console.log('AFTER_SAVE', JSON.stringify(after))

// 重开看有没有落库
await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC?docNo=ZZJY-2026-12-0002', { timeout: 60000 })
await page.waitForTimeout(8000)
console.log('REOPEN', JSON.stringify(await page.evaluate(() => {
  const s = document.querySelector('.qc-rec-sheet'); const i = s && s.__vueParentComponent
  return { 送检: i?.props.head['送检数量'], 合格: i?.props.head['合格数量'], 不合格: i?.props.head['不合格数量'] }
})))
console.log('DONE')
