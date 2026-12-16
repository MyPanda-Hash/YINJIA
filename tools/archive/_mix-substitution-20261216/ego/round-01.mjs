const task = await createTaskSpace("mix-substitution-20261216-01")
const page = task.page('p1')
const root = decodeURIComponent(new URL('.',import.meta.url).pathname).replace(/^\/(?=[A-Z]:)/i,'')
const shot = async filename => {
  const {windowId} = await page.cdp('Browser.getWindowForTarget', {})
  await task.cdp('Browser.setWindowBounds', {windowId,bounds:{windowState:'normal'}})
  await page.screenshot({path:root+filename+'.png'})
}
await page.goto('http://127.0.0.1:8191/#/panelx/list/MIX_SUBSTITUTE')
await page.waitForFunction(()=>document.body.innerText.length>40)
console.log((await page.snapshot()).slice(-1400))
