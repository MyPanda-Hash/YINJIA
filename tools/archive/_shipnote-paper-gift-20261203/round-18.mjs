// round-18:用「每行都是一款货」的文档重测产能(11/12/13/14 行)
import { writeFileSync } from 'node:fs'
const task = await taskSpace('shipnote-paper-20261203')
const page = task.page('p1')
const outDir = 'C:/Users/Lenovo/ego/shipnote-paper-20261203/'
for (const n of [11, 12, 13, 14]) {
  await page.goto(`file:///D:/YINJIA-main/_scratch/shipnote-paper-20261203/doc-n${n}.html`, { timeout: 30000 })
  await page.waitForTimeout(900)
  const r = await page.cdp('Page.printToPDF', {
    preferCSSPageSize: true, printBackground: true,
    marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
  })
  writeFileSync(outDir + `cap-${n}.pdf`, Buffer.from(r.data, 'base64'))
}
console.log('printed cap-11..14')
await task.finish({ keep: [] })
