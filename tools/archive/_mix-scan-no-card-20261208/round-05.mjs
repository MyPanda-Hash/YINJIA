const task = await taskSpace('mix-scan-card-removal-20261208')
const page = task.page('p1')
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
await page.goto('http://localhost:5173/#/panelx/list/MOBILE_MIX_SCAN?mobile=1', { timeout: 40000 })
await page.waitForTimeout(5000)
// 展开已完成
const doneHead = await page.evaluate(() => {
  const el = [...document.querySelectorAll('.mm-grp-head')].find((h) => (h.innerText || '').includes('已完成'))
  const r = el.getBoundingClientRect()
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
})
await page.mouse.click(doneHead.x, doneHead.y)
await page.waitForTimeout(1500)

// 点第一行的「去称重 / 打半成品标」
const btn = await page.evaluate(() => {
  const row = document.querySelector('.mm-doc.is-done')
  const b = [...row.querySelectorAll('.mm-doc-l5 button')].find((x) => (x.innerText || '').includes('去称重'))
  const r = b.getBoundingClientRect()
  return { x: r.x + r.width / 2, y: r.y + r.height / 2, docNo: (row.querySelector('.mm-doc-no')?.innerText || '').trim() }
})
await page.mouse.click(btn.x, btn.y)
await page.waitForTimeout(5000)
const weighed = await page.evaluate(() => ({
  hash: location.hash,
  title: (document.querySelector('.sd-title')?.innerText || '').trim(),
  docNo: (document.querySelector('.sd-sub2')?.innerText || '').trim(),
  hasScale: !!document.querySelector('.sd-scale'),
  weighBtn: [...document.querySelectorAll('.sd-row button')].map((b) => (b.innerText || '').replace(/\s+/g, ' ').trim()),
}))
console.log('FROM_ROW ' + JSON.stringify({ clicked: btn.docNo, weighed }, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-scan-card-removal-20261208/round-05-weigh-page.png' })

// 点返回箭头 → 应回到「扫码混料」列表(不是另一个"半成品清单")
await page.evaluate(() => document.querySelector('.sd-back').click())
await page.waitForTimeout(2500)
const back = await page.evaluate(() => ({
  hash: location.hash,
  hasMixList: !!document.querySelector('.mm-top'),
  cardTitles: [...document.querySelectorAll('.mm-card .mm-sec')].map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim()),
}))
console.log('BACK ' + JSON.stringify(back, null, 2))
await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-scan-card-removal-20261208/round-05-back.png' })
