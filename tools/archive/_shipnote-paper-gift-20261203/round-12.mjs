// round-12:钉死「一张纸最多几条」—— 11 / 12 / 13 行各打一次 PDF,数页数
import { writeFileSync } from 'node:fs'
const task = await taskSpace('shipnote-paper-20261203')
const page = task.page('p1')
const outDir = 'C:/Users/Lenovo/ego/shipnote-paper-20261203/'
for (const n of [11, 12, 13]) {
  await page.goto(`file:///D:/YINJIA-main/_scratch/shipnote-paper-20261203/doc-${n}.html`, { timeout: 30000 })
  await page.waitForTimeout(900)
  const r = await page.cdp('Page.printToPDF', {
    preferCSSPageSize: true, printBackground: true,
    marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
  })
  writeFileSync(outDir + `rows-${n}.pdf`, Buffer.from(r.data, 'base64'))
}
console.log('printed 11/12/13')
await task.finish({ keep: [] })
