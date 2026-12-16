const task = await useTaskSpace("mix-substitution-20261216-01")
const page = task.page('p1')
const root = decodeURIComponent(new URL('.',import.meta.url).pathname).replace(/^\/(?=[A-Z]:)/i,'')
const shot = async filename => {
  const {windowId} = await page.cdp('Browser.getWindowForTarget', {})
  await task.cdp('Browser.setWindowBounds', {windowId,bounds:{windowState:'normal'}})
  await page.screenshot({path:root+filename+'.png'})
}
await page.evaluate(()=>document.querySelector('.sub-option').scrollIntoView({block:'center'}))
await shot('mix-options')
const mat = 'input[placeholder="扫物料码或输入物料编码"]'
await page.fill(mat,'YJ-ZX-001|T1216')
await page.press(mat,'Enter')
await page.waitForFunction(()=>document.querySelector('.sub-used') || document.body.innerText.includes('T1216') || document.body.innerText.includes('不允许'),undefined,{timeout:4000}).catch(()=>{})
console.log(await page.evaluate(()=>[document.body.innerText.slice(-635),document.querySelector('.sub-used')?.outerHTML?.slice(0,150)]))
await page.evaluate(()=>document.querySelector('.sub-used')?.scrollIntoView({block:'center'}))
await shot('mix-scan')
