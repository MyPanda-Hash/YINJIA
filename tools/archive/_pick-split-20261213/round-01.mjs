const task=await createTaskSpace('YINJIA 领料发料分岗 20261213')
const page=task.page("p1")
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})}
await page.goto("http://localhost:5173/fixture.html",{timeout:30000})
console.log(await page.snapshot())
