const task = await taskSpace('selfmade-insp-20261204')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC', { timeout: 60000 })
await page.waitForTimeout(4000)
console.log(JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  text: (document.body.innerText || '').slice(-1200),
})), null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-selfmade-insp-20261204/round-03-list.png', fullPage: false })
console.log(await page.snapshot())
