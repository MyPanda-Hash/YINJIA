// round-14: 必填补齐后，用非法数量(送检1/合格1/不合格111)保存 —— 看后端硬校验是否拦住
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
    if (it) { it.click(); return true }
    return false
  }, want)
  await page.waitForTimeout(350)
  return { clicked: r, opts: opts.slice(0, 10) }
}
const read = () => page.evaluate(() => {
  const s = document.querySelector('.qc-rec-sheet'); const i = s && s.__vueParentComponent
  const h = i && i.props.head
  return { 送检: h?.['送检数量'], 合格: h?.['合格数量'], 不合格: h?.['不合格数量'], 结论: h?.['检验结论'], 意见: h?.['处理意见'], 状态: h?.['单据状态'], rows: h?.detail?.items?.length }
})

await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC?docNo=ZZJY-2026-12-0002', { timeout: 60000 })
await page.waitForTimeout(8000)

// 带入检验项（表体空 → 先补一行）
await page.evaluate(() => document.querySelector('.qc-rec-sheet .qr-carry-btn')?.click())
await page.waitForTimeout(4000)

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
console.log('judge', JSON.stringify(await pickOption('.qc-rec-sheet .qr-table tbody tr:nth-child(1) td.c-judge', '合格')))
console.log('verdict', JSON.stringify(await pickOption('.qc-rec-sheet .qr-foot-table tr:nth-child(1) td:nth-child(4)', '合格')))
const disp = await pickOption('.qc-rec-sheet .qr-foot-table tr:nth-child(2) td:nth-child(4)', '213')
if (!disp.clicked) {
  await page.click('.qc-rec-sheet .qr-foot-table tr:nth-child(2) td:nth-child(4)')
  await page.waitForTimeout(300)
  await page.keyboard.type('让步使用', { delay: 30 })
  await page.waitForTimeout(300)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(400)
}
console.log('BEFORE', JSON.stringify(await read()))

await page.evaluate(() => document.querySelectorAll('.el-message').forEach((e) => e.remove()))
const t0 = Date.now()
await page.evaluate(() => {
  const b = [...document.querySelectorAll('.approval-side .as-side-btn')].find((el) => (el.textContent || '').trim() === '保存')
  if (b) b.click()
})
await page.waitForTimeout(6000)
console.log('AFTER', JSON.stringify({
  ms: Date.now() - t0,
  msgs: await page.evaluate(() => [...document.querySelectorAll('.el-message, .el-message-box__message, .el-notification__content')].map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim())),
  head: await read(),
}))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) {}
await page.screenshot({ path: OUT + '/round-14-invalid-save.png', fullPage: false })
console.log('DONE')
