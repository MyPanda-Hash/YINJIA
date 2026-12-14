const task=await useTaskSpace("成品仓位验证1214")
const page=task.page("p1")
const shot=async(name)=>{
 const w=await page.cdp('Browser.getWindowForTarget',{})
 if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
 await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})
}
const show=async()=>console.log((await page.snapshot()).slice(-1150))
const goto=async code=>page.goto('http://127.0.0.1:8107/#/panelx/list/'+code)
await shot('split-ready')
if(!await page.evaluate(()=>document.body.innerText.includes('测试库')&&document.querySelector('.fg-bin').innerText.includes('数量 60'))) throw Error()
await page.click('loc=role:button[name="确认提交"]')
await page.waitForFunction(()=>!!document.querySelector('.el-message-box'))
await show()
