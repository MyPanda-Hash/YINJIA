// round-62.mjs — 看清补打出去的是什么:打印层里应有 2 张标签(每件一张)
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
await page.waitForTimeout(300)
await page.evaluate(() => {
  window.__printCalls = 0
  window.__printHtml = ''
  window.print = () => {
    window.__printCalls += 1
    const host = document.getElementById('yj-print-host')
    window.__printHtml = host ? host.innerHTML : ''
  }
})
const clicked = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const row = [...document.querySelectorAll('.mm-doc.is-done')].find((el) => txt(el.querySelector('.mm-doc-no')) === 'PL2611180001')
  const btn = row && row.querySelector('.mm-reprint')
  if (btn) { btn.click(); return true }
  return false
})
await page.waitForTimeout(4000)
const out = await page.evaluate(() => {
  const html = window.__printHtml || ''
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  return {
    printCalls: window.__printCalls || 0,
    labelCount: (html.match(/class="lbl"/g) || []).length,
    hasTitle: html.includes('半成品标签'),
    weights: [...html.matchAll(/1\.5[0-9]?\s*(?:kg)?/g)].map((m) => m[0]).slice(0, 6),
    msg: [...document.querySelectorAll('.el-message, .mm-ok, .mm-err')].map(txt).filter(Boolean),
  }
})
console.log(JSON.stringify({ clicked, out }, null, 2))
