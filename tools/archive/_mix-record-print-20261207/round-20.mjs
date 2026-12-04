/**
 * round-20 —— 只做「截图取证」:点打印 → 直接切 print 媒体截图(不先跑 printToPDF,
 *              否则打印层会被 afterprint 清掉)。同时数一次行数/空行。
 */
const task = await taskSpace('mix-record-print-20261207')
const page = task.page('p1')
await page.waitForTimeout(400)

// 页面上已选好单(round-19 选的是 PL2611180001);没有就重选一次
const hasSheet = await page.evaluate(() => document.querySelectorAll('.mr-sheet tbody tr').length > 0)
if (!hasSheet) {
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
    if (rows > 0) break
  }
}

await page.evaluate(() => {
  window.__printCalls = 0
  window.print = () => { window.__printCalls += 1 }
  const btn = [...document.querySelectorAll('.mr-controls button')].find((b) => (b.textContent || '').includes('打印'))
  if (btn) btn.click()
})
await page.waitForTimeout(2000)
await page.cdp('Emulation.setEmulatedMedia', { media: 'print' })
await page.waitForTimeout(900)
console.log('paper:', JSON.stringify(await page.evaluate(() => {
  const card = document.querySelector('#yj-print-host .card')
  if (!card) return null
  const r = card.getBoundingClientRect()
  const trs = [...card.querySelectorAll('tbody tr')]
  const midEmpty = trs.filter((tr) => {
    const tds = [...tr.querySelectorAll('td')]
    const mid = tds.length >= 6 ? tds.slice(4, 10) : tds.slice(0, 6)
    return mid.length === 6 && mid.every((td) => !(td.textContent || '').trim())
  })
  return {
    widthMm: Math.round(r.width / 96 * 25.4),
    rows: trs.length,
    emptyRows: midEmpty.length,
    printCalls: window.__printCalls,
  }
})))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-record-print-20261207/round-20-print-media.png', fullPage: true })
await page.cdp('Emulation.setEmulatedMedia', { media: '' })
