const task = await taskSpace('mix-scan-card-removal-20261208')
const page = task.page('p1')
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
await page.goto('http://localhost:5173/#/panelx/list/MOBILE_MIX_SCAN?mobile=1', { timeout: 40000 })
await page.waitForSelector('.mm-doc', { timeout: 30000 })
await page.waitForTimeout(1500)

async function rows() {
  return await page.evaluate(() => document.querySelectorAll('.mm-doc.is-done').length)
}

// 1) 先试 DOM 点击
await page.evaluate(() => {
  const el = [...document.querySelectorAll('.mm-grp-head')].find((h) => (h.innerText || '').includes('已完成'))
  if (el) el.click()
})
await page.waitForTimeout(1500)
let n = await rows()
console.log('rows after dom click = ' + n)
if (!n) {
  const head = await page.evaluate(() => {
    const el = [...document.querySelectorAll('.mm-grp-head')].find((h) => (h.innerText || '').includes('已完成'))
    const r = el.getBoundingClientRect()
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
  })
  await page.mouse.click(head.x, head.y)
  await page.waitForTimeout(2000)
  n = await rows()
  console.log('rows after mouse click = ' + n)
}

const target = await page.evaluate(() => {
  const row = document.querySelector('.mm-doc.is-done')
  if (!row) return null
  const b = [...row.querySelectorAll('.mm-doc-l5 button')].find((x) => (x.innerText || '').includes('去称重'))
  if (!b) return null
  b.scrollIntoView({ block: 'center' })
  const r = b.getBoundingClientRect()
  return { x: r.x + r.width / 2, y: r.y + r.height / 2, docNo: (row.querySelector('.mm-doc-no')?.innerText || '').trim() }
})
console.log('TARGET ' + JSON.stringify(target))
if (target) {
  await page.mouse.click(target.x, target.y)
  await page.waitForTimeout(5000)
  const weighed = await page.evaluate(() => ({
    hash: location.hash,
    title: (document.querySelector('.sd-title')?.innerText || '').trim(),
    docNo: (document.querySelector('.sd-sub2')?.innerText || '').trim(),
    hasScale: !!document.querySelector('.sd-scale'),
    weighBtn: [...document.querySelectorAll('.sd-row button')].map((b) => (b.innerText || '').replace(/\s+/g, ' ').trim()),
  }))
  console.log('WEIGHED ' + JSON.stringify({ clicked: target.docNo, weighed }, null, 2))
  await page.screenshot({ path: 'C:/Users/Lenovo/ego/mix-scan-card-removal-20261208/round-06-weigh-page.png' })

  await page.evaluate(() => { const b = document.querySelector('.sd-back'); if (b) b.click() })
  await page.waitForTimeout(3000)
  const back = await page.evaluate(() => ({
    hash: location.hash,
    hasMixList: !!document.querySelector('.mm-top'),
    cardTitles: [...document.querySelectorAll('.mm-card .mm-sec')].map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim()),
  }))
  console.log('BACK ' + JSON.stringify(back, null, 2))
}
