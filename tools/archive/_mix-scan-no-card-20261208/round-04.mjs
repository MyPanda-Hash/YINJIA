const task = await taskSpace('mix-scan-card-removal-20261208')
const page = task.page('p1')
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
await page.goto('http://localhost:5173/#/panelx/list/MOBILE_MIX_SCAN?mobile=1', { timeout: 40000 })
await page.waitForTimeout(6000)
const heads = await page.evaluate(() => [...document.querySelectorAll('.mm-grp-head')].map((el) => {
  const r = el.getBoundingClientRect()
  return { text: (el.innerText || '').replace(/\s+/g, ' ').trim(), x: r.x + r.width / 2, y: r.y + r.height / 2 }
}))
console.log('HEADS ' + JSON.stringify(heads, null, 2))
const done = heads.find((h) => h.text.includes('已完成'))
if (done) {
  await page.mouse.click(done.x, done.y)
}
await page.waitForTimeout(2000)
const state = await page.evaluate(() => ({
  rows: document.querySelectorAll('.mm-doc.is-done').length,
  arrowOpen: [...document.querySelectorAll('.mm-grp-head')].map((el) => ({
    t: (el.innerText || '').replace(/\s+/g, ' ').trim(),
    open: !!el.querySelector('.mm-grp-arrow.open'),
  })),
  firstRowButtons: [...document.querySelectorAll('.mm-doc.is-done')].slice(0, 1).map((el) =>
    [...el.querySelectorAll('.mm-doc-l5 button')].map((b) => (b.innerText || '').replace(/\s+/g, ' ').trim())),
}))
console.log('STATE ' + JSON.stringify(state, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-scan-card-removal-20261208/round-04-mobile-done.png' })
