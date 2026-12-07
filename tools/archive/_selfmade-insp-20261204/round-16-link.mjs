const task = await taskSpace('selfmade-insp-20261204')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC', { timeout: 60000 })
await page.waitForTimeout(3500)
const links = await page.evaluate(() => [...document.querySelectorAll('.qr-doclinks .qr-doclink-in')].map((e) => (e.innerText || '').replace(/\s+/g, ' ').trim()))
console.log('links=' + JSON.stringify(links))
await page.click('.qr-doclinks .qr-doclink-in >> nth=1')
await page.waitForTimeout(3500)
const st = await page.evaluate(() => ({
  url: location.href,
  bodyTail: (document.body.innerText || '').slice(-800),
}))
console.log(JSON.stringify(st, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-insp-20261204/round-16-inbound-link.png', fullPage: false })
