// round-06:压紧后实测 —— 1/3/6/8/10/12/14 行各打一次 PDF,看页数与纸型
import { writeFileSync } from 'node:fs'
const task = await taskSpace('shipnote-paper-20261203')
const page = task.page('p1')
const outDir = 'C:/Users/Lenovo/ego/shipnote-paper-20261203/'
const res = {}
for (const n of [1, 3, 6, 8, 10, 12, 14]) {
  await page.goto(`file:///D:/YINJIA-main/_scratch/shipnote-paper-20261203/doc-${n}.html`, { timeout: 30000 })
  await page.waitForTimeout(900)
  const r = await page.cdp('Page.printToPDF', {
    preferCSSPageSize: true, printBackground: true,
    marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
  })
  const p = outDir + `rows-${n}.pdf`
  writeFileSync(p, Buffer.from(r.data, 'base64'))
  // 用 CDP 拿不到页数 ⇒ 交给外面 node 解析;这里只保证 PDF 落盘
  res[n] = p
}
console.log(JSON.stringify(res, null, 2))
await task.finish({ keep: [] })
