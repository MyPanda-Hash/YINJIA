// round-11:doc-6to1.html(真单 6 条明细 → 1 行)→ PDF,交样
import { writeFileSync } from 'node:fs'
const task = await taskSpace('shipnote-paper-20261203')
const page = task.page('p1')
await page.goto('file:///D:/YINJIA-main/_scratch/shipnote-paper-20261203/doc-6to1.html', { timeout: 30000 })
await page.waitForTimeout(1200)
const txt = await page.evaluate(() => (document.body.innerText || '').replace(/\s+/g, ' ').trim())
console.log('文本 =', txt)
const r = await page.cdp('Page.printToPDF', {
  preferCSSPageSize: true, printBackground: true,
  marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
})
writeFileSync('C:/Users/Lenovo/ego/shipnote-paper-20261203/XSCK-20261010-00003-出货单-6行并1行.pdf', Buffer.from(r.data, 'base64'))
console.log('pdf ok')
await task.finish({ keep: [] })
