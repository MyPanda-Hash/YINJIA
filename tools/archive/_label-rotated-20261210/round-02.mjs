const task = await taskSpace('label-diag-20261210')
const page = await task.newPage()
await page.goto('file:///D:/workspace/yinjia/_scratch/label-diag/selfmade-card.html', { timeout: 30000 })
await page.waitForTimeout(600)
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 283, height: 378, deviceScaleFactor: 1, mobile: false })
await page.waitForTimeout(300)
const info = await page.evaluate(() => {
  const q = (s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] }
  return { lbl: q('.lbl'), rows: q('.rows'), qr: q('.qr'), rowTexts: [...document.querySelectorAll('.lbl .row')].map((e) => (e.textContent||'').trim()) }
})
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/label-diag-20261210/selfmade-75x100.png' })
console.log('ok')


