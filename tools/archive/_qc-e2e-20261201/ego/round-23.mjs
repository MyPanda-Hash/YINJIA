// 第 7 轮:看板视图 + 三张单据纸面截图(本次造数链路)
const task = await taskSpace('qc-e2e-20261201')
const page = task.page('p1')
const shot = async (name) => {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(400)
  } catch (e) { console.log('restore skip: ' + e.message) }
  await page.screenshot({ path: `C:/Users/Lenovo/ego/qc-e2e-20261201/${name}.png` })
}

// ① 看板视图(筛已完成)
await page.goto('http://36.140.66.163:8090/#/qc/flowMonitor', { timeout: 60000 })
await page.waitForTimeout(7000)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('button, .el-radio-button__inner')].find((e) => (e.textContent || '').replace(/\s+/g, '') === '看板')
  if (b) b.click()
})
await page.waitForTimeout(2000)
await page.evaluate(() => {
  const sel = [...document.querySelectorAll('.el-select')].find((e) => (e.textContent || '').includes('未完成'))
  if (sel) sel.querySelector('.el-select__wrapper')?.click()
})
await page.waitForTimeout(1000)
await page.evaluate(() => {
  const el = [...document.querySelectorAll('.el-select-dropdown__item')].find((o) => (o.textContent || '').replace(/\s+/g, '') === '已完成')
  if (el) el.click()
})
await page.waitForTimeout(4500)
console.log('看板文本: ' + (await page.evaluate(() => {
  const t = (document.body.innerText || '').replace(/\s+/g, ' ')
  const i = t.indexOf('20261129')
  return i > 0 ? t.slice(Math.max(0, i - 200), i + 500) : '(未出现本次批次)'
})))
await shot('round-23-board')

// ② 不合格品处理单(来料)
await page.goto('http://36.140.66.163:8090/#/panelx/list/QC_TC_IN?docNo=TCI-2026-11-0002', { timeout: 60000 })
await page.waitForTimeout(8000)
console.log('处理单页: ' + (await page.evaluate(() => (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 420))))
await shot('round-24-tcin')

// ③ 来料检验单
await page.goto('http://36.140.66.163:8090/#/panelx/list/QC_INSP?docNo=IJ-2026-11-0027', { timeout: 60000 })
await page.waitForTimeout(8000)
console.log('检验单页: ' + (await page.evaluate(() => (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 420))))
await shot('round-25-qcinsp')

// ④ 采购入库单(特采 40)
await page.goto('http://36.140.66.163:8090/#/panelx/list/PURCHASE_IN?docNo=PI-2026-11-0179', { timeout: 60000 })
await page.waitForTimeout(8000)
console.log('入库单页: ' + (await page.evaluate(() => (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 420))))
await shot('round-26-purchasein')
