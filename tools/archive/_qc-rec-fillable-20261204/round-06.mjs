// round-06: 正式库 ZZJY-2026-12-0002 端到端：三数量真打字 + 结论/意见/判定 → 保存 → 重开 + 查库
const OUT = 'D:/workspace/yinjia/_scratch/ego-selinsp-fill-20261204'
const task = await taskSpace('selinsp-fill-20261204')
const page = task.page('p1')

async function pickOption(selectSel, optionText) {
  await page.click(selectSel)
  await page.waitForTimeout(400)
  const r = await page.evaluate((txt) => {
    const items = [...document.querySelectorAll('.el-select-dropdown__item')].filter((e) => e.offsetParent !== null)
    const it = items.find((e) => (e.textContent || '').trim() === txt) || items.find((e) => (e.textContent || '').includes(txt))
    if (!it) return { clicked: false, visible: items.map((e) => (e.textContent || '').trim()).slice(0, 20) }
    it.click()
    return { clicked: true }
  }, optionText)
  await page.waitForTimeout(350)
  return r
}

const readHead = () => page.evaluate(() => {
  const s = document.querySelector('.qc-rec-sheet')
  const inst = s && s.__vueParentComponent
  const h = inst ? JSON.parse(JSON.stringify(inst.props.head)) : null
  const detail = h && h.detail && Array.isArray(h.detail.items) ? h.detail.items.map((r) => ({ 检验项: r['检验项'], 检测标准: r['检测标准'], 检验方法: r['检验方法'], 结果1: r['结果1'], 单项判定: r['单项判定'] })) : null
  return h ? {
    送检数量: h['送检数量'], 合格数量: h['合格数量'], 不合格数量: h['不合格数量'],
    检验结论: h['检验结论'], 处理意见: h['处理意见'], 单据状态: h['单据状态'],
    detail,
  } : null
})

await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC?docNo=ZZJY-2026-12-0002', { timeout: 60000 })
await page.waitForTimeout(7000)
console.log('A', JSON.stringify(await readHead()))

// ① 三个数量：真点 + 真打字
for (const [name, sel, val] of [
  ['送检数量', '.qc-rec-sheet .qr-head-table tbody tr:nth-child(3) td:nth-child(4)', '100'],
  ['合格数量', '.qc-rec-sheet .qr-head-table tbody tr:nth-child(4) td:nth-child(2)', '90'],
  ['不合格数量', '.qc-rec-sheet .qr-head-table tbody tr:nth-child(4) td:nth-child(4)', '10'],
]) {
  await page.click(sel, { timeout: 5000 })
  await page.waitForTimeout(200)
  await page.keyboard.press('Control+A')
  await page.keyboard.type(val, { delay: 45 })
  await page.waitForTimeout(200)
}
console.log('B(数量填完)', JSON.stringify(await readHead()))

// ② 明细第 1 行 单项判定 = 合格
const judgePick = await pickOption('.qc-rec-sheet .qr-table tbody tr:first-child td.c-judge', '合格')
console.log('judge', JSON.stringify(judgePick))
// ③ 表尾 检验结论 = 合格
const verdictPick = await pickOption('.qc-rec-sheet .qr-foot-table tr:nth-child(1) .qr-value', '合格')
console.log('verdict', JSON.stringify(verdictPick))
// ④ 处理意见 = 让步使用（标准库候选）
const disposalPick = await pickOption('.qc-rec-sheet .qr-foot-table tr:nth-child(2) .qr-value', '让步使用')
console.log('disposal', JSON.stringify(disposalPick))
await page.waitForTimeout(300)
console.log('C(全填完)', JSON.stringify(await readHead()))

// ⑤ 保存
const clicked = await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.approval-side .as-side-btn')].find((el) => (el.textContent || '').trim() === '保存')
  if (btn) btn.click()
  return !!btn
})
await page.waitForTimeout(6000)
const toasts = await page.evaluate(() => [...document.querySelectorAll('.el-message, .el-message-box__message')].map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim()))
console.log('SAVE clicked=' + clicked, 'TOASTS', JSON.stringify(toasts))
console.log('D(保存后)', JSON.stringify(await readHead()))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) {}
await page.screenshot({ path: OUT + '/round-06-saved.png', fullPage: false })

// ⑥ 重开页面（从接口取）
await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC?docNo=ZZJY-2026-12-0002', { timeout: 60000 })
await page.waitForTimeout(7000)
console.log('E(重开后)', JSON.stringify(await readHead()))
await page.screenshot({ path: OUT + '/round-06-reloaded.png', fullPage: false })
console.log('DONE')
