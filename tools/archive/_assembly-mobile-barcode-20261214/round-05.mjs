const task=await useTaskSpace('YINJIA 手机组装与成品标签 1214')
const page=task.page('p1')
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})}
console.log((await page.snapshot()).slice(0,210))
await page.goto('http://localhost:5173/#/panelx/list/MOBILE_REPORT')
await page.waitForFunction(()=>document.body.innerText.includes('提交报工'))
console.log((await page.snapshot()).slice(-1500))
