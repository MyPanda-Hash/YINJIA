// round-21:服务器上「明细最多」的那张单(10 行)出纸成 PDF,验证一张打得完
import { writeFileSync } from 'node:fs'
const task = await taskSpace('shipnote-paper-20261203')
const page = task.page('p1')
await page.goto('file:///D:/YINJIA-main/_scratch/shipnote-paper-20261203/doc-max.html', { timeout: 30000 })
await page.waitForTimeout(1200)
const r = await page.cdp('Page.printToPDF', {
  preferCSSPageSize: true, printBackground: true,
  marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
})
writeFileSync('C:/Users/Lenovo/ego/shipnote-paper-20261203/XSCK-20250604-00006-出货单-10行.pdf', Buffer.from(r.data, 'base64'))
const txt = await page.evaluate(() => (document.body.innerText || '').replace(/\s+/g, ' ').trim())
console.log('文本 =', txt)
await task.finish({ keep: [] })
