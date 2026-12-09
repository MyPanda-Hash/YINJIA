const task = await taskSpace('op-schedule-20261208')
const page = task.page('p1')
// 弹窗仍在(round-04 打开):选初始线(投料1)
await page.click('.prp-init .el-select')
await page.waitForTimeout(800)
console.log('init options=' + JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')].map((e) => (e.innerText || '').trim()).filter(Boolean))))
await page.evaluate(() => {
  const it = [...document.querySelectorAll('.el-select-dropdown__item')].find((e) => (e.innerText || '').includes('投料1'))
  if (it) it.click()
})
await page.waitForTimeout(600)
// 表格三行依次选线
const picks = ['成型1线', '切炭线', '组装线']
for (let i = 0; i < picks.length; i++) {
  await page.click(`.el-dialog .el-table__body-wrapper .el-table__row:nth-child(${i + 1}) .el-select`)
  await page.waitForTimeout(700)
  const items = await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')].map((e) => (e.innerText || '').trim()).filter(Boolean))
  console.log(`row${i + 1} options=` + JSON.stringify(items.slice(0, 8)))
  await page.evaluate((want) => {
    const it = [...document.querySelectorAll('.el-select-dropdown__item')].find((e) => (e.innerText || '').includes(want))
    if (it) it.click()
  }, picks[i])
  await page.waitForTimeout(600)
}
console.log(JSON.stringify(await page.evaluate(() => ({
  values: [...document.querySelectorAll('.el-dialog .el-select .el-input__inner')].map((e) => e.value),
})), null, 2))
// 提交
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.el-dialog__footer button, .el-dialog button')].find((x) => (x.textContent || '').trim() === '排产')
  if (b) b.click()
})
await page.waitForTimeout(4000)
console.log(JSON.stringify(await page.evaluate(() => ({
  msgs: [...document.querySelectorAll('.el-message__content')].map((e) => (e.innerText || '').trim()),
  dialogOpen: !!document.querySelector('.el-dialog'),
})), null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-op-schedule-20261208/round-05.png' })
