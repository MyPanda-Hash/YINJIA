/**
 * round-18 —— 取证现状:纸面里到底几行"空行"?浏览器打印出来的纸是横向还是纵向?
 *              用 CDP Page.printToPDF(preferCSSPageSize=true) 生成真 PDF,读 MediaBox。
 */
const task = await taskSpace('mix-record-print-20261207')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/WO_MIXING_LIST', { timeout: 60000 })
await page.waitForTimeout(5000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }

// 选一张有单号、且纸面能取出来的
let picked = null
for (let i = 0; i < 6; i++) {
  const ok = await page.evaluate((idx) => {
    const nodes = [...document.querySelectorAll('.mr-doc')]
    const t = nodes.find((n) => /^PL/.test(((n.querySelector('.mr-doc-no') || {}).textContent || '').trim()))
    if (!t) return false
    t.click()
    return true
  }, i)
  if (!ok) break
  await page.waitForTimeout(2800)
  const rows = await page.evaluate(() => document.querySelectorAll('.mr-sheet tbody tr').length)
  if (rows > 0) { picked = rows; break }
  // 换下一张:点列表里下一张 PL 单
  await page.evaluate(() => {
    const nodes = [...document.querySelectorAll('.mr-doc')]
    const i2 = nodes.findIndex((n) => !n.classList.contains('is-active') && /^PL/.test(((n.querySelector('.mr-doc-no') || {}).textContent || '').trim()))
    if (i2 >= 0) nodes[i2].click()
  })
  await page.waitForTimeout(2500)
}
console.log('panel rows:', picked)

await page.evaluate(() => {
  window.__printCalls = 0
  window.print = () => { window.__printCalls += 1 }
  const btn = [...document.querySelectorAll('.mr-controls button')].find((b) => (b.textContent || '').includes('打印'))
  if (btn) btn.click()
})
await page.waitForTimeout(2200)

const stat = await page.evaluate(() => {
  const host = document.getElementById('yj-print-host')
  const trs = [...document.querySelectorAll('#yj-print-host .card tbody tr')]
  const emptyRows = trs.filter((tr) => {
    const tds = [...tr.querySelectorAll('td')]
    // 中间六列(物料级)全空 = 空行
    const midCells = tds.slice(4, 10)
    return midCells.length === 6 && midCells.every((td) => !(td.textContent || '').trim())
  })
  return {
    pageRule: ((host || {}).innerHTML || '').match(/@page\{[^}]*\}/)?.[0],
    totalRows: trs.length,
    emptyRows: emptyRows.length,
    filledRows: trs.length - emptyRows.length,
  }
})
console.log('sheet:', JSON.stringify(stat))

// 真 PDF:preferCSSPageSize ⇒ 按 @page 尺寸出页;读 MediaBox 看横向/纵向
const pdf = await page.cdp('Page.printToPDF', { preferCSSPageSize: true, printBackground: true })
const buf = Buffer.from(pdf.data, 'base64')
const { writeFileSync } = await import('node:fs')
writeFileSync('C:/Users/Lenovo/ego/mix-record-print-20261207/round-18.pdf', buf)
const text = buf.toString('latin1')
const boxes = [...text.matchAll(/MediaBox\s*\[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\]/g)]
  .map((m) => ({ w: +(+m[3] - +m[1]).toFixed(1), h: +(+m[4] - +m[2]).toFixed(1) }))
console.log('pdf pages:', JSON.stringify(boxes), 'mm:', JSON.stringify(boxes.map((b) => ({ w: Math.round(b.w / 72 * 25.4), h: Math.round(b.h / 72 * 25.4) }))))
