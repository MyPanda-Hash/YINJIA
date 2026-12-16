const task = await useTaskSpace("mix-substitution-20261216-01")
const page = task.page('p1')
const root = decodeURIComponent(new URL('.',import.meta.url).pathname).replace(/^\/(?=[A-Z]:)/i,'')
const shot = async filename => {
  const {windowId} = await page.cdp('Browser.getWindowForTarget', {})
  await task.cdp('Browser.setWindowBounds', {windowId,bounds:{windowState:'normal'}})
  await page.screenshot({path:root+filename+'.png'})
}
await page.click('loc=role:button[name="新增数据"]')
console.log((await page.snapshot()).slice(-1960))
console.log(await page.evaluate(()=>[...document.querySelectorAll('.el-table__body tr')].slice(0,2).map(r=>r.outerHTML.slice(0,950))))
