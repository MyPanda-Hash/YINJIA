const task=await useTaskSpace('YINJIA 领料发料分岗 20261213')
const page=task.page('p1')
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})}
await page.click("text=LL-TEST-001");await page.waitForFunction(()=>document.body.innerText.includes("发料明细"))
console.log((await page.snapshot()).split('\n').filter(l=>/textbox|button|待发|发料|数量|批次/.test(l)).join('\n'))
