// round-07: 继续 round-06（表体为空 → 先「带入检验要求」）→ 填判定/结论/意见 → 保存 → 重开 + 查库
const OUT = 'D:/workspace/yinjia/_scratch/ego-selinsp-fill-20261204'
const task = await taskSpace('selinsp-fill-20261204')
const page = task.page('p1')

async function optionsOf() {
  return page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')].filter((e) => e.offsetParent !== null).map((e) => (e.textContent || '').trim()))
}
async function pickOption(selectSel, want) {
  await page.click(selectSel, { timeout: 5000 })
  await page.waitForTimeout(450)
  const opts = await optionsOf()
  const r = await page.evaluate((txt) => {
    const items = [...document.querySelectorAll('.el-select-dropdown__item')].filter((e) => e.offsetParent !== null)
    const it = items.find((e) => (e.textContent || '').trim() === txt)
    if (!it) return { clicked: false }
    it.click()
    return { clicked: true }
  }, want)
  await page.waitForTimeout(350)
  return { ...r, opts: opts.slice(0, 20) }
}
const read = () => page.evaluate(() => {
  const s = document.querySelector('.qc-rec-sheet')
  const inst = s && s.__vueParentComponent
  const h = inst ? inst.props.head : null
  if (!h) return null
  const items = h.detail && Array.isArray(h.detail.items) ? h.detail.items : []
  return {
    送检数量: h['送检数量'], 合格数量: h['合格数量'], 不合格数量: h['不合格数量'],
    检验结论: h['检验结论'], 处理意见: h['处理意见'], 单据状态: h['单据状态'],
    rows: items.length,
    first: items[0] ? { 检验项: items[0]['检验项'], 检测标准: items[0]['检测标准'], 单项判定: items[0]['单项判定'] } : null,
  }
})

await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC?docNo=ZZJY-2026-12-0002', { timeout: 60000 })
await page.waitForTimeout(7000)
console.log('A', JSON.stringify(await read()))

// 表体为空 → 带入检验要求
const carry = await page.evaluate(() => {
  const b = document.querySelector('.qc-rec-sheet .qr-carry-btn')
  if (b) { b.click(); return true }
  return false
})
await page.waitForTimeout(4000)
console.log('carry clicked=' + carry, 'B', JSON.stringify(await read()))

// 三个数量
for (const [sel, val] of [
  ['.qc-rec-sheet .qr-head-table tbody tr:nth-child(3) td:nth-child(4)', '100'],
  ['.qc-rec-sheet .qr-head-table tbody tr:nth-child(4) td:nth-child(2)', '90'],
  ['.qc-rec-sheet .qr-head-table tbody tr:nth-child(4) td:nth-child(4)', '10'],
]) {
  await page.click(sel, { timeout: 5000 })
  await page.waitForTimeout(150)
  await page.keyboard.press('Control+A')
  await page.keyboard.type(val, { delay: 45 })
  await page.waitForTimeout(150)
}
console.log('C', JSON.stringify(await read()))

// 判定
console.log('judge', JSON.stringify(await pickOption('.qc-rec-sheet .qr-table tbody tr:nth-child(1) td.c-judge', '合格')))
// 结论
console.log('verdict', JSON.stringify(await pickOption('.qc-rec-sheet .qr-foot-table tr:nth-child(1) .qr-value', '合格')))
// 意见（先看候选；选不到就手敲）
const disp = await pickOption('.qc-rec-sheet .qr-foot-table tr:nth-child(2) .qr-value', '让步使用')
console.log('disposal', JSON.stringify(disp))
if (!disp.clicked) {
  await page.click('.qc-rec-sheet .qr-foot-table tr:nth-child(2) .qr-value')
  await page.waitForTimeout(300)
  await page.keyboard.type('检验合格，准予入库', { delay: 30 })
  await page.waitForTimeout(300)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(400)
}
console.log('D', JSON.stringify(await read()))

// 保存
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.approval-side .as-side-btn')].find((el) => (el.textContent || '').trim() === '保存')
  if (btn) btn.click()
})
await page.waitForTimeout(7000)
const toasts = await page.evaluate(() => [...document.querySelectorAll('.el-message, .el-message-box__message')].map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim()))
console.log('TOASTS', JSON.stringify(toasts))
console.log('E(保存后)', JSON.stringify(await read()))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) {}
await page.screenshot({ path: OUT + '/round-07-saved.png', fullPage: false })

await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC?docNo=ZZJY-2026-12-0002', { timeout: 60000 })
await page.waitForTimeout(7000)
console.log('F(重开后)', JSON.stringify(await read()))
await page.screenshot({ path: OUT + '/round-07-reloaded.png', fullPage: false })
console.log('DONE')
