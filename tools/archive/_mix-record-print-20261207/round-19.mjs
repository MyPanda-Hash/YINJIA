/**
 * round-19 —— 复验:空行是否消失 + 真 PDF 纸张是否 A4 横向。
 */
const task = await taskSpace('mix-record-print-20261207')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/WO_MIXING_LIST', { timeout: 60000 })
await page.reload({ timeout: 60000 })
await page.waitForTimeout(5000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }

// 逐张试,直到纸面能取出来 + 有物料行
let okDoc = null
for (let i = 0; i < 6; i++) {
  const no = await page.evaluate((idx) => {
    const node = [...document.querySelectorAll('.mr-doc')][idx]
    if (!node) return null
    node.click()
    return ((node.querySelector('.mr-doc-no') || {}).textContent || '').trim()
  }, i)
  if (!no) break
  await page.waitForTimeout(2600)
  const rows = await page.evaluate(() => document.querySelectorAll('.mr-sheet tbody tr').length)
  if (rows > 0) { okDoc = { no, rows }; break }
}
console.log('picked:', JSON.stringify(okDoc))

await page.evaluate(() => {
  window.__printCalls = 0
  window.print = () => { window.__printCalls += 1 }
  const btn = [...document.querySelectorAll('.mr-controls button')].find((b) => (b.textContent || '').includes('打印'))
  if (btn) btn.click()
})
await page.waitForTimeout(2200)

const stat = await page.evaluate(() => {
  const host = document.getElementById('yj-print-host')
  const html = host ? host.innerHTML : ''
  const trs = [...document.querySelectorAll('#yj-print-host .card tbody tr')]
  const midEmpty = trs.filter((tr) => {
    const tds = [...tr.querySelectorAll('td')]
    const mid = tds.length >= 6 ? tds.slice(4, 10) : tds.slice(0, 6)
    return mid.length === 6 && mid.every((td) => !(td.textContent || '').trim())
  })
  return {
    printCalls: window.__printCalls,
    pageRule: (html.match(/@page\{[^}]*\}/) || [''])[0],
    rows: trs.length,
    emptyRows: midEmpty.length,
    rowspan: (html.match(/rowspan="(\d+)"/) || [])[1],
    printCount: (document.querySelector('.mr-picked') || {}).textContent,
  }
})
console.log('sheet:', JSON.stringify(stat))

// 真 PDF:纸张尺寸(横向应为 297×210mm)
const pdf = await page.cdp('Page.printToPDF', { preferCSSPageSize: true, printBackground: true })
const buf = Buffer.from(pdf.data, 'base64')
const { writeFileSync } = await import('node:fs')
writeFileSync('C:/Users/Lenovo/ego/mix-record-print-20261207/round-19.pdf', buf)
const text = buf.toString('latin1')
const boxes = [...text.matchAll(/MediaBox\s*\[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\]/g)]
  .map((m) => ({ wmm: Math.round((+m[3] - +m[1]) / 72 * 25.4), hmm: Math.round((+m[4] - +m[2]) / 72 * 25.4) }))
console.log('pdf:', JSON.stringify(boxes))

await page.cdp('Emulation.setEmulatedMedia', { media: 'print' })
await page.waitForTimeout(900)
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-record-print-20261207/round-19-print-media.png', fullPage: true })
await page.cdp('Emulation.setEmulatedMedia', { media: '' })
