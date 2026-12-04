/**
 * round-13 —— 点**有单号**的那张(PL…),再打印取证。
 */
const task = await taskSpace('mix-record-print-20261207')
const page = task.page('p1')
await page.waitForTimeout(500)

console.log('docs:', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.mr-doc-no')].map((e) => e.textContent.trim()))))

const picked = await page.evaluate(() => {
  const nodes = [...document.querySelectorAll('.mr-doc')]
  const target = nodes.find((n) => /^PL/.test(((n.querySelector('.mr-doc-no') || {}).textContent || '').trim()))
  if (!target) return null
  target.click()
  return (target.querySelector('.mr-doc-no') || {}).textContent
})
console.log('picked:', picked)
await page.waitForTimeout(4500)
console.log('sheet:', JSON.stringify(await page.evaluate(() => ({
  toolbar: (document.querySelector('.mr-controls') || {}).innerText,
  rows: document.querySelectorAll('.mr-sheet tbody tr').length,
  btnDisabled: (() => { const b = [...document.querySelectorAll('.mr-controls button')].find((x) => (x.textContent || '').includes('打印')); return b ? b.disabled : null })(),
  sheetAlert: (document.querySelector('.mr-alert .el-alert__title') || {}).innerText,
}))))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-record-print-20261207/round-13-panel.png' })

await page.evaluate(() => {
  window.__printCalls = 0
  window.print = () => { window.__printCalls += 1 }
  const btn = [...document.querySelectorAll('.mr-controls button')].find((b) => (b.textContent || '').includes('打印'))
  if (btn) btn.click()
})
await page.waitForTimeout(2500)
console.log('print:', JSON.stringify(await page.evaluate(() => {
  const host = document.getElementById('yj-print-host')
  const html = host ? host.innerHTML : ''
  return {
    printCalls: window.__printCalls,
    a4Landscape: /@page\{size:297mm 210mm/.test(html),
    pageRule: (html.match(/@page\{[^}]*\}/) || [''])[0],
    wordBreak: (html.match(/word-break:[a-z-]+/) || [])[0],
    th: (html.match(/<th>/g) || []).length,
    merged: (html.match(/rowspan="\d+"/g) || []).length,
    docCells: [...html.matchAll(/class="mg">([^<]*)</g)].map((m) => m[1]),
    printCount: (document.querySelector('.mr-picked') || {}).textContent,
    msg: [...document.querySelectorAll('.el-message')].map((m) => (m.textContent || '').replace(/\s+/g, ' ').trim()),
  }
})))

await page.cdp('Emulation.setEmulatedMedia', { media: 'print' })
await page.waitForTimeout(900)
console.log('paper:', JSON.stringify(await page.evaluate(() => {
  const c = document.querySelector('#yj-print-host .card')
  if (!c) return null
  const r = c.getBoundingClientRect()
  return { w: Math.round(r.width), h: Math.round(r.height), mm: [Math.round(r.width / 96 * 25.4), Math.round(r.height / 96 * 25.4)] }
})))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-record-print-20261207/round-13-print-media.png', fullPage: true })
await page.cdp('Emulation.setEmulatedMedia', { media: '' })
