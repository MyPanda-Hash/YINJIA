const task = await taskSpace('wo-bom-sheet-20261211')
const page = task.page('p1')
const log = (...a) => console.log(...a)

await page.goto('http://127.0.0.1:8090/?mobile=1#/panelx/list/MOBILE_WO_BOM_SHEET', { timeout: 45000 })
await page.waitForTimeout(4000)
log('URL =', await page.url())
log(JSON.stringify(await page.evaluate(() => ({
  title: document.title,
  body: (document.body.innerText || '').replace(/\s+/g, ' ').slice(0, 200),
  scans: document.querySelectorAll('.mws-scan').length,
  scansUp: document.querySelectorAll('.mws-scan input').length,
  scansIn: document.querySelectorAll('input.mws-scan').length,
  scanCls: [...document.querySelectorAll('input')].map((i) => i.className),
  inputs: [...document.querySelectorAll('input')].map((i) => i.placeholder || i.type),
  login: !!document.querySelector('input[placeholder*="账号"]'),
}))))
await page.screenshot({ path: 'C:/Users/vigna/ego/wo-bom-sheet-20261211/round-15-inspect.png' })
task.finish({ keep: [] })
