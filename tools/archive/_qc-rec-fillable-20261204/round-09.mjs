// round-09: 验证"整格可点 + 占位符 + 悬停/聚焦底色"（不保存，DB 保持空）
const OUT = 'D:/workspace/yinjia/_scratch/ego-selinsp-fill-20261204'
const task = await taskSpace('selinsp-fill-20261204')
const page = task.page('p1')

await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC?docNo=ZZJY-2026-12-0002', { timeout: 60000 })
await page.waitForTimeout(8000)

const SELS = {
  送检数量: '.qc-rec-sheet .qr-head-table tbody tr:nth-child(3) td:nth-child(4)',
  合格数量: '.qc-rec-sheet .qr-head-table tbody tr:nth-child(4) td:nth-child(2)',
  不合格数量: '.qc-rec-sheet .qr-head-table tbody tr:nth-child(4) td:nth-child(4)',
}
const info = await page.evaluate((sels) => {
  const out = {}
  for (const [k, sel] of Object.entries(sels)) {
    const td = document.querySelector(sel)
    const inp = td && td.querySelector('input')
    const r = td && td.getBoundingClientRect()
    out[k] = {
      hasTd: !!td,
      cls: td ? td.className : null,
      hasInput: !!inp,
      placeholder: inp ? inp.placeholder : null,
      tdBox: r ? { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } : null,
    }
  }
  // 必填星号:抬头标签
  const labels = [...document.querySelectorAll('.qc-rec-sheet .qr-head-table th')].map((th) => (th.innerText || '').replace(/\s+/g, ' ').trim())
  return { cells: out, labels }
}, SELS)
console.log('INFO', JSON.stringify(info, null, 1))

// ① 点格子的**最下沿**(原来是死区):应当也能聚焦到输入框
const box = info.cells.送检数量.tdBox
await page.mouse.click(box.x + Math.round(box.w / 2), box.y + box.h - 2)
await page.waitForTimeout(350)
const focusAfterEdgeClick = await page.evaluate(() => ({ tag: document.activeElement?.tagName, cls: document.activeElement?.className, ph: document.activeElement?.placeholder }))
console.log('EDGE_CLICK_FOCUS', JSON.stringify(focusAfterEdgeClick))

// ② 打字 → 值进模型
await page.keyboard.type('100', { delay: 50 })
await page.waitForTimeout(350)
const typed = await page.evaluate(() => {
  const s = document.querySelector('.qc-rec-sheet'); const i = s && s.__vueParentComponent
  return { inputVal: document.querySelector('.qc-rec-sheet .qr-head-table tbody tr:nth-child(3) td:nth-child(4) input')?.value, model: i?.props.head['送检数量'] }
})
console.log('TYPED', JSON.stringify(typed))

// ③ 悬停样式(读计算样式,不靠肉眼)
const hoverStyle = await page.evaluate((sel) => {
  const td = document.querySelector(sel)
  const cs = getComputedStyle(td)
  return { bg: cs.backgroundColor, shadow: cs.boxShadow, cursor: cs.cursor }
}, SELS.合格数量)
console.log('STYLE(no hover)', JSON.stringify(hoverStyle))
await page.mouse.move(box.x + 30, box.y + 10)
await page.waitForTimeout(400)
const hoverStyle2 = await page.evaluate((sel) => {
  const td = document.querySelector(sel)
  const cs = getComputedStyle(td)
  return { bg: cs.backgroundColor, shadow: cs.boxShadow, cursor: cs.cursor }
}, SELS.合格数量)
console.log('STYLE(hover)', JSON.stringify(hoverStyle2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) {}
await page.screenshot({ path: OUT + '/round-09-affordance.png', fullPage: false })
console.log('SHOT ok')
