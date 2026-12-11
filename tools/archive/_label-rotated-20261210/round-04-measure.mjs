const task = await taskSpace('label-diag-20261210')
const page = await task.newPage()
await page.goto('file:///D:/workspace/yinjia/_scratch/label-diag/card.html', { timeout: 30000 })
await page.waitForTimeout(600)
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 283, height: 378, deviceScaleFactor: 2, mobile: false })
await page.waitForTimeout(300)
const info = await page.evaluate(() => {
  const card = document.querySelector('.card').getBoundingClientRect()
  const qr = document.querySelector('.card .qr').getBoundingClientRect()
  const rows = [...document.querySelectorAll('.card .f')].map((e) => e.getBoundingClientRect())
  const s = card.width / 75
  return {
    cardMM: [+(card.width / s).toFixed(2), +(card.height / s).toFixed(2)],
    rowsTopMM: +((rows[0].top - card.top) / s).toFixed(2),
    rowsBottomMM: +((rows[rows.length - 1].bottom - card.top) / s).toFixed(2),
    qrTopMM: +((qr.top - card.top) / s).toFixed(2),
    qrBottomMM: +((qr.bottom - card.top) / s).toFixed(2),
    qrWidthMM: +(qr.width / s).toFixed(2),
    qrCenterOffsetMM: +(((qr.left + qr.right) / 2 - (card.left + card.right) / 2) / s).toFixed(2),
  }
})
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/label-diag-20261210/card-stacked.png' })
console.log('shot')
