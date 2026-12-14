const task=await useTaskSpace("成品仓位验证1214")
const page=task.page("p1")
const shot=async(name)=>{
 const w=await page.cdp('Browser.getWindowForTarget',{})
 if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
 await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})
}
const show=async()=>console.log((await page.snapshot()).slice(-1150))
const goto=async code=>page.goto('http://127.0.0.1:8107/#/panelx/list/'+code)
await page.fill('input[placeholder="模糊搜索"]','FI-2026-10-0124')
await page.click('loc=role:button[name="查找"]')
await page.waitForFunction(()=>document.body.innerText.includes('FI-2026-10-0124'),undefined,{timeout:4000}).catch(()=>{})
console.log((await page.snapshot()).split('\n').filter(s=>/分单|成品打码|FI-|ERP|已审核|T201/.test(s)).slice(-19))
console.log(await page.evaluate(()=>Array.from(document.querySelectorAll('button')).filter(x=>x.innerText.includes('分单')).map(x=>x.outerHTML.slice(0,240))))
