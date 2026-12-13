const task=await useTaskSpace('YINJIA 手机组装与成品标签 1214')
const page=task.page('p1')
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})}
await page.click('loc=role:menuitem[name="退出"]')
await page.waitForFunction(()=>document.body.innerText.includes('进入系统')||document.querySelector('.el-message-box'))
console.log((await page.snapshot()).split('\n').filter(l=>/退出|确定|进入系统|登录工作台/.test(l)).slice(-7))
