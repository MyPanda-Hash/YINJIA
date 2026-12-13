const task=await useTaskSpace('YINJIA 领料发料分岗 20261213')
const page=task.page('p1')
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})}
await page.cdp("Emulation.clearDeviceMetricsOverride",{})
console.log((await page.snapshot()).split('\n').slice(0,10).join('\n'))
await page.click('loc=role:button[name="仓库发料"]');await page.waitForFunction(()=>document.body.innerText.includes('打开单据'),undefined,{timeout:3500});console.log((await page.snapshot()).split('\n').slice(-16).join('\n'))
