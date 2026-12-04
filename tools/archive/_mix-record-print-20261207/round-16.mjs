/**
 * round-16 —— 逐张试到纸面能取出来为止,再打印 + 量合并格(批次号/时间是否一行)。
 */
const task = await taskSpace('mix-record-print-20261207')
const page = task.page('p1')
await page.waitForTimeout(300)

const names = await page.evaluate(() => [...document.querySelectorAll('.mr-doc')]
  .map((n, i) => ({ i, no: ((n.querySelector('.mr-doc-no') || {}).textContent || '').trim() }))
  .filter((x) => /^PL/.test(x.no)))
console.log('candidates:', JSON.stringify(names))

let ok = null
for (const c of names.slice(0, 6)) {
  await page.evaluate((idx) => { const n = [...document.querySelectorAll('.mr-doc')][idx]; if (n) n.click() }, c.i)
  await page.waitForTimeout(2500)
  const st = await page.evaluate(() => ({
    rows: document.querySelectorAll('.mr-sheet tbody tr').length,
    toolbar: (document.querySelector('.mr-controls') || {}).innerText,
    alert: (document.querySelector('.mr-alert .el-alert__title') || {}).innerText,
  }))
  console.log(c.no, JSON.stringify(st))
  if (st.rows > 0) { ok = c.no; break }
}
console.log('usable:', ok)

await page.evaluate(() => {
  window.__printCalls = 0
  window.print = () => { window.__printCalls += 1 }
  const btn = [...document.querySelectorAll('.mr-controls button')].find((b) => (b.textContent || '').includes('打印'))
  if (btn) btn.click()
})
await page.waitForTimeout(2500)
console.log('print:', JSON.stringify(await page.evaluate(() => {
  const html = (document.getElementById('yj-print-host') || {}).innerHTML || ''
  return {
    printCalls: window.__printCalls,
    a4: /@page\{size:297mm 210mm/.test(html),
    th: (html.match(/<th>/g) || []).length,
    merged: (html.match(/rowspan="\d+"/g) || []).length,
    printCount: (document.querySelector('.mr-picked') || {}).textContent,
  }
})))

await page.cdp('Emulation.setEmulatedMedia', { media: 'print' })
await page.waitForTimeout(900)
console.log('cells:', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('#yj-print-host td.mg')].map((td) => {
  const r = td.getBoundingClientRect()
  const cs = getComputedStyle(td)
  return { text: (td.textContent || '').trim(), w: Math.round(r.width), h: Math.round(r.height), fs: cs.fontSize, lh: cs.lineHeight }
}))))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-record-print-20261207/round-16-print-media.png', fullPage: true })
await page.cdp('Emulation.setEmulatedMedia', { media: '' })
