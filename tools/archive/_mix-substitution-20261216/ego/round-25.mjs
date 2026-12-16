const task = await useTaskSpace("mix-substitution-20261216-01")
const page = task.page('p1')
const root = decodeURIComponent(new URL('.',import.meta.url).pathname).replace(/^\/(?=[A-Z]:)/i,'')
const shot = async filename => {
  const {windowId} = await page.cdp('Browser.getWindowForTarget', {})
  await task.cdp('Browser.setWindowBounds', {windowId,bounds:{windowState:'normal'}})
  await page.screenshot({path:root+filename+'.png'})
}
console.log(await page.evaluate(()=>[document.body.innerText.slice(0,240),document.querySelectorAll('.el-table__body tr:not(.ph-row)').length]))
