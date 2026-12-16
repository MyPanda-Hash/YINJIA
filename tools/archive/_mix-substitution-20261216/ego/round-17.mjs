const task = await useTaskSpace("mix-substitution-20261216-01")
const page = task.page('p1')
const root = decodeURIComponent(new URL('.',import.meta.url).pathname).replace(/^\/(?=[A-Z]:)/i,'')
const shot = async filename => {
  const {windowId} = await page.cdp('Browser.getWindowForTarget', {})
  await task.cdp('Browser.setWindowBounds', {windowId,bounds:{windowState:'normal'}})
  await page.screenshot({path:root+filename+'.png'})
}
await page.goto('http://127.0.0.1:8191/#/panelx/list/MOBILE_MIX_SCAN/doc?wo=GD-2026-12-0003&line=1')
await page.waitForFunction(()=>document.body.innerText.includes('A-54-08')&&document.body.innerText.includes('YJ-ZX-003'),undefined,{timeout:5000})
console.log('excluded candidates',await page.evaluate(()=>document.querySelectorAll('.sub-option').length))
console.log((await page.snapshot({scope:'full_page'})).split('\n').filter(x=>x.includes('输入物料编码')))
const mat = 'input[placeholder="扫物料码或输入物料编码"]'
await page.fill(mat,'YJ-ZX-001|T1216')
await page.press(mat,'Enter')
await page.waitForFunction(()=>document.body.innerText.includes('不允许'),undefined,{timeout:4000}).catch(()=>{})
console.log(await page.evaluate(()=>document.body.innerText.split('\n').filter(x=>x.includes('不允许')||x.includes('核对'))))
await page.evaluate(()=>document.querySelector('input[placeholder="扫物料码或输入物料编码"]').scrollIntoView({block:'center'}))
await shot('mix-denied')
