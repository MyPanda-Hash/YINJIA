const task = await useTaskSpace("mix-substitution-20261216-01")
const page = task.page('p1')
const root = decodeURIComponent(new URL('.',import.meta.url).pathname).replace(/^\/(?=[A-Z]:)/i,'')
const shot = async filename => {
  const {windowId} = await page.cdp('Browser.getWindowForTarget', {})
  await task.cdp('Browser.setWindowBounds', {windowId,bounds:{windowState:'normal'}})
  await page.screenshot({path:root+filename+'.png'})
}
await page.fill('.el-table__body tr:not(.ph-row) td:nth-child(8) input','TEST-MIX-20261216-8191')
await page.click('.el-table__body tr:not(.ph-row) td:nth-child(9) .cell-lazy')
console.log((await page.snapshot()).split('\n').filter(x=>x.includes('保存')||x.includes('switch')||x.includes('TEST-MIX')))
console.log(await page.evaluate(()=>document.querySelector('.el-table__body tr:not(.ph-row) td:nth-child(9)').outerHTML.slice(-620)))
