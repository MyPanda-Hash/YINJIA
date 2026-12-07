const task = await taskSpace('verify-20261202')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/QC_BHC', { timeout: 30000 })
await page.waitForTimeout(3500)
console.log(JSON.stringify(await page.evaluate(() => ({
  hash: location.hash,
  buttons: [...document.querySelectorAll('button')].map(b => (b.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 30),
  side: [...document.querySelectorAll('.as-side-btn')].map(b => (b.textContent || '').replace(/\s+/g, ' ').trim()),
  body: (document.body.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 400),
})), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/verify-20261202/round-04-bhc.png' })
