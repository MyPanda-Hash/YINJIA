// 12 行 + 超长供应商名:联单档续页情况、抬头长值是否换行(不许截断/溢出)
const task = await taskSpace('print-narrow-probe')
const page = await task.newPage()
await page.goto('file:///D:/workspace/yinjia/tools/archive/_delivery-lian-dan-20261211/dn-roll-many.html', { timeout: 30000 })
await page.waitForTimeout(400)
await page.cdp('Emulation.setEmulatedMedia', { media: 'print' })
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 881, height: 3000, deviceScaleFactor: 1, mobile: false })
await page.waitForTimeout(200)

const m = await page.evaluate(() => {
  const de = document.documentElement
  const info = document.querySelector('.info')
  const f = [...document.querySelectorAll('.info .f')].map((e) => e.textContent.trim())
  return {
    contentH: Math.round(document.body.scrollHeight),
    overflow: de.scrollWidth - window.innerWidth,
    infoScroll: Math.round(info.scrollWidth),
    fields: f,
    rows: document.querySelectorAll('table tbody tr').length,
  }
})
console.log('内容高', (m.contentH * 25.4 / 96).toFixed(1), 'mm / 可印 132mm')
console.log('横向溢出', m.overflow, 'px  .info 内容宽', (m.infoScroll * 25.4 / 96).toFixed(1), 'mm / 可印 233mm')
console.log('抬头字段:', JSON.stringify(m.fields, null, 0))
console.log('表格行数', m.rows)

const res = await page.cdp('Page.printToPDF', { printBackground: true, preferCSSPageSize: true })
const buf = Buffer.from(res.data, 'base64')
const latin = buf.toString('latin1')
const pages = (latin.match(/\/Type\s*\/Page[^s]/g) || []).length
const box = (latin.match(/MediaBox\s*\[([^\]]+)\]/) || [])[1]
const mm = box.split(/\s+/).slice(2).map((n) => Math.round(Number(n) / 72 * 25.4))
console.log(`12 行联单:${pages} 页,${mm[0]}×${mm[1]}mm`)
await task.finish({ keep: [] })
