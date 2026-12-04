// round-08: 接着 round-07（数量/判定已填）→ 检验结论/处理意见 → 保存 → 重开 + 查库
const OUT = 'D:/workspace/yinjia/_scratch/ego-selinsp-fill-20261204'
const task = await taskSpace('selinsp-fill-20261204')
const page = task.page('p1')

async function pickOption(selectSel, want) {
  await page.click(selectSel, { timeout: 5000 })
  await page.waitForTimeout(450)
  const opts = await page.evaluate(() => [...document.querySelectorAll('.el-select-dropdown__item')].filter((e) => e.offsetParent !== null).map((e) => (e.textContent || '').trim()))
  const r = await page.evaluate((txt) => {
    const items = [...document.querySelectorAll('.el-select-dropdown__item')].filter((e) => e.offsetParent !== null)
    const it = items.find((e) => (e.textContent || '').trim() === txt)
    if (!it) return { clicked: false }
    it.click()
    return { clicked: true }
  }, want)
  await page.waitForTimeout(400)
  return { ...r, opts: opts.slice(0, 12) }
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
    first: items[0] ? { 检验项: items[0]['检验项'], 单项判定: items[0]['单项判定'] } : null,
  }
})

console.log('A', JSON.stringify(await read()))

// 检验结论 = 第 1 行右值格（td:nth-child(4)）
console.log('verdict', JSON.stringify(await pickOption('.qc-rec-sheet .qr-foot-table tr:nth-child(1) td:nth-child(4)', '合格')))
// 处理意见 = 第 2 行右值格
const disp = await pickOption('.qc-rec-sheet .qr-foot-table tr:nth-child(2) td:nth-child(4)', '让步使用')
console.log('disposal', JSON.stringify(disp))
if (!disp.clicked) {
  await page.click('.qc-rec-sheet .qr-foot-table tr:nth-child(2) td:nth-child(4)')
  await page.waitForTimeout(300)
  await page.keyboard.type('检验合格，准予入库', { delay: 30 })
  await page.waitForTimeout(400)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(500)
}
console.log('B', JSON.stringify(await read()))

// 保存
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.approval-side .as-side-btn')].find((el) => (el.textContent || '').trim() === '保存')
  if (btn) btn.click()
})
await page.waitForTimeout(8000)
const toasts = await page.evaluate(() => [...document.querySelectorAll('.el-message, .el-message-box__message')].map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim()))
console.log('TOASTS', JSON.stringify(toasts))
console.log('C(保存后)', JSON.stringify(await read()))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) {}
await page.screenshot({ path: OUT + '/round-08-saved.png', fullPage: false })

await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC?docNo=ZZJY-2026-12-0002', { timeout: 60000 })
await page.waitForTimeout(8000)
console.log('D(重开后)', JSON.stringify(await read()))
await page.screenshot({ path: OUT + '/round-08-reloaded.png', fullPage: false })
console.log('DONE')
