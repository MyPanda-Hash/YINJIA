// 复验:改完之后(工作区未提交版)送货单 A4 档在窄纸上的横向溢出是否归零
const task = await taskSpace('print-narrow-probe')
const page = await task.newPage()
await page.goto('file:///D:/workspace/yinjia/_scratch/print-narrow-probe/dn-a4.html', { timeout: 30000 })
await page.waitForTimeout(500)
await page.cdp('Emulation.setEmulatedMedia', { media: 'print' })

const out = []
for (const mm of [210, 190, 170, 150, 140, 130, 120]) {
  const w = Math.round(mm / 25.4 * 96)
  await page.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: 2000, deviceScaleFactor: 1, mobile: false })
  await page.waitForTimeout(120)
  const m = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    info: Math.round((document.querySelector('.info') || {}).scrollWidth || 0),
  }))
  out.push({ 纸宽: mm, 版面: w, scrollWidth: m.sw, 溢出: m.sw - w, info内容: m.info })
}
console.log('=== 修复后(工作区版)dn-a4.html ===')
for (const r of out) console.log(String(r.纸宽).padStart(4), 'mm  版面', String(r.版面).padStart(4), '  scrollWidth', String(r.scrollWidth).padStart(4), '  溢出', String(r.溢出).padStart(4), 'px  .info', r.info内容)

await page.cdp('Emulation.clearDeviceMetricsOverride')
const pdf = await page.cdp('Page.printToPDF', { printBackground: true, preferCSSPageSize: true })
const latin = Buffer.from(pdf.data, 'base64').toString('latin1')
console.log('A4 档 PDF: 页数=' + (latin.match(/\/Type\s*\/Page[^s]/g) || []).length + '  MediaBox=' + ((latin.match(/MediaBox\s*\[([^\]]+)\]/) || [])[1] || '?'))

await task.finish({ keep: [] })
