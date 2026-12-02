// round-14:跨编码合并样张 —— PDF + 量「多编码格」是否把编码拆开/顶出格子
import { writeFileSync } from 'node:fs'
const task = await taskSpace('shipnote-paper-20261203')
const page = task.page('p1')
await page.goto('file:///D:/YINJIA-main/_scratch/shipnote-paper-20261203/doc-crosscode.html', { timeout: 30000 })
await page.waitForTimeout(1200)
const geo = await page.evaluate(() => {
  const mm = (v) => +((v / 96) * 25.4).toFixed(1)
  const table = document.querySelector('table')
  const rows = [...document.querySelectorAll('tbody tr')].map((tr) => {
    const tds = [...tr.children]
    return {
      cells: tds.map((td) => (td.textContent || '').trim()),
      h: mm(tr.getBoundingClientRect().height),
      codeSpans: td_(tds) ? [...td_(tds).querySelectorAll('.cd')].map((s) => ({ t: s.textContent.trim(), h: mm(s.getBoundingClientRect().height) })) : [],
    }
  })
  function td_ (tds) { return tds[2] }
  const overflow = [...document.querySelectorAll('td')].filter((td) => td.scrollWidth > td.clientWidth + 1)
    .map((td) => (td.textContent || '').trim())
  return { tableMm: mm(table.getBoundingClientRect().width), rows, overflowCells: overflow }
})
console.log(JSON.stringify(geo, null, 2))
const r = await page.cdp('Page.printToPDF', {
  preferCSSPageSize: true, printBackground: true,
  marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
})
writeFileSync('C:/Users/Lenovo/ego/shipnote-paper-20261203/XSCK-20261126-00009-出货单-跨编码合并.pdf', Buffer.from(r.data, 'base64'))
const txt = await page.evaluate(() => (document.body.innerText || '').replace(/\s+/g, ' ').trim())
console.log('文本 =', txt)
await task.finish({ keep: [] })
