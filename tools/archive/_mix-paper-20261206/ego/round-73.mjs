// round-73.mjs — ③ 标识卡版式:第一行「混料编号」、第二行「工单号#行号」
//   (用桩拦 window.print,读打印层里 .row 的标签与值;同时确认没走打印站点时退回本机打印)
const task = await taskSpace('mix-paper-20261206')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/MOBILE_SEMI_PRINT/doc?docNo=PL2611170001', { timeout: 60000 })
await page.waitForTimeout(4500)
await page.evaluate(() => {
  window.__printHtml = ''
  window.__printCalls = 0
  window.print = () => {
    window.__printCalls += 1
    const host = document.getElementById('yj-print-host')
    window.__printHtml = host ? host.innerHTML : ''
  }
})
const clicked = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const btns = [...document.querySelectorAll('button')].filter((b) => /^(打印|补打)$/.test(txt(b)))
  if (btns.length) { btns[0].click(); return txt(btns[0]) }
  return ''
})
await page.waitForTimeout(3500)
const out = await page.evaluate(() => {
  const html = window.__printHtml || ''
  const rows = [...html.matchAll(/<div class="row"><span class="k">([^<]*)<\/span><span class="v[^"]*">([^<]*)<\/span>/g)]
    .map((m) => `${m[1].replace(/:/g, '')}=${m[2]}`)
  return {
    clicked: window.__printCalls,
    labelCount: (html.match(/class="lbl"/g) || []).length,
    rows: rows.slice(0, 7),
    hasQr: /<img src="data:image/.test(html),
  }
})
console.log(JSON.stringify({ clicked, out }, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-paper-20261206/r73-label.png' })
