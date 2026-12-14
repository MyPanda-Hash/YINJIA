const task=await useTaskSpace("成品仓位验证1214")
const page=task.page("p1")
const shot=async(name)=>{
 const w=await page.cdp('Browser.getWindowForTarget',{})
 if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
 await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})
}
const show=async()=>console.log((await page.snapshot()).slice(-1150))
const goto=async code=>page.goto('http://127.0.0.1:8107/#/panelx/list/'+code)
await page.fill('input[placeholder="成品箱码或物料编码"]','T201|20261021')
await page.click('loc=role:button[name="查询"]')
await page.waitForFunction(()=>document.querySelectorAll('.fg-bin article.match').length===2||document.querySelector('.el-message--error'),undefined,{timeout:4000}).catch(()=>{})
console.log(await page.evaluate(()=>[document.querySelector('.fg-bin')?.innerText,[...document.querySelectorAll('.fg-bin article.match')].map(e=>getComputedStyle(e).backgroundColor)]))
await show()
