// round-10: 悬停/聚焦样式、只读格说明、参照格不受影响（不保存）
const OUT = 'D:/workspace/yinjia/_scratch/ego-selinsp-fill-20261204'
const task = await taskSpace('selinsp-fill-20261204')
const page = task.page('p1')

await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC?docNo=ZZJY-2026-12-0002', { timeout: 60000 })
await page.waitForTimeout(8000)

const HG = '.qc-rec-sheet .qr-head-table tbody tr:nth-child(4) td:nth-child(2)'
const box = await page.evaluate((sel) => {
  const r = document.querySelector(sel).getBoundingClientRect()
  return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }
}, HG)

// ① 悬停样式
await page.mouse.move(box.x + Math.round(box.w / 2), box.y + Math.round(box.h / 2))
await page.waitForTimeout(450)
console.log('HOVER', JSON.stringify(await page.evaluate((sel) => {
  const cs = getComputedStyle(document.querySelector(sel))
  return { bg: cs.backgroundColor, shadow: cs.boxShadow, cursor: cs.cursor }
}, HG)))

// ② 聚焦样式（点格子最右侧空白处 → 焦点进 input，格子出现内描边）
await page.mouse.click(box.x + box.w - 40, box.y + Math.round(box.h / 2))
await page.waitForTimeout(450)
console.log('FOCUS', JSON.stringify(await page.evaluate((sel) => {
  const cs = getComputedStyle(document.querySelector(sel))
  return { active: document.activeElement?.className, bg: cs.backgroundColor, shadow: cs.boxShadow }
}, HG)))

// ③ 只读格说明（文件编码 / 物料批次）
console.log('LOCK_HINTS', JSON.stringify(await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.qc-rec-sheet .qr-head-table tbody tr')]
  const pick = (tr, tdIdx) => rows[tr]?.children[tdIdx]?.getAttribute('title') || ''
  return { 物料批次: pick(1, 3), 文件编码: pick(4, 1), 检验依据: pick(4, 3) }
})))

// ④ 参照格仍要能开弹窗（新加的整格 click 不能抢掉它）
await page.click('.qc-rec-sheet .qr-head-table tbody tr:nth-child(1) td:nth-child(2) .qr-ref-ctl', { timeout: 5000 })
await page.waitForTimeout(1500)
console.log('REF_DIALOG_OPEN', JSON.stringify(await page.evaluate(() => {
  const d = [...document.querySelectorAll('.el-dialog, .el-overlay')].filter((e) => e.offsetParent !== null)
  return { count: d.length, title: d[0] ? (d[0].innerText || '').replace(/\s+/g, ' ').slice(0, 60) : null }
})))
await page.keyboard.press('Escape')
await page.waitForTimeout(600)

// ⑤ 再看一眼整张纸
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) {}
await page.screenshot({ path: OUT + '/round-10-check.png', fullPage: false })
console.log('SHOT ok')
