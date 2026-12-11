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
  const mm = (v) => +(v / s).toFixed(2)
  return {
    cardMM: [mm(card.width), mm(card.height)],
    rowsTopMM: mm(rows[0].top - card.top),
    rowsBottomMM: mm(rows[rows.length - 1].bottom - card.top),
    qrTopMM: mm(qr.top - card.top),
    qrBottomMM: mm(qr.bottom - card.top),
    qrLeftMM: mm(qr.left - card.left),
    qrRightMM: mm(qr.right - card.left),
    qrSizeMM: [mm(qr.width), mm(qr.height)],
  }
})
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/label-diag-20261210/card-down27.png' })
console.log('shot')
