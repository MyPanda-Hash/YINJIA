const task = await taskSpace('verify-20261202')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/QC_PROC_INSP', { timeout: 30000 })
await page.waitForTimeout(3000)
console.log(JSON.stringify(await page.evaluate(() => ({
  side: [...document.querySelectorAll('.as-side-btn')].map(b => (b.textContent || '').replace(/\s+/g,' ').trim()).filter(Boolean),
  body: (document.body.textContent || '').replace(/\s+/g,' ').trim().slice(0, 300),
})), null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/verify-20261202/round-11-proc-insp.png' })
