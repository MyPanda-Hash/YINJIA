const task = await useTaskSpace("mix-substitution-20261216-01")
const page = task.page('p1')
const root = decodeURIComponent(new URL('.',import.meta.url).pathname).replace(/^\/(?=[A-Z]:)/i,'')
const shot = async filename => {
  const {windowId} = await page.cdp('Browser.getWindowForTarget', {})
  await task.cdp('Browser.setWindowBounds', {windowId,bounds:{windowState:'normal'}})
  await page.screenshot({path:root+filename+'.png'})
}
await page.click('.el-table__body tr:not(.ph-row) td:nth-child(2) input')
await page.waitForFunction(()=>document.querySelector('.rpd-table .el-table__body tr'))
console.log((await page.snapshot()).split('dialog').pop().slice(0,1200))
console.log((await page.snapshot()).slice(-500))
