const task=await useTaskSpace('YINJIA 手机组装与成品标签 1214')
const page=task.page('p1')
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})}
await page.cdp('Emulation.clearDeviceMetricsOverride',{})
await page.goto('http://localhost:5173/#/panelx/list/BARCODE_FIN')
await page.reload()
await page.waitForFunction(()=>document.body.innerText.includes('打印标签')||document.body.innerText.includes('选一个面板')||document.body.innerText.includes('登录工厂'),undefined,{timeout:4800}).catch(()=>{})
console.log(await page.url())
console.log((await page.snapshot({scope:'full_page'})).split('\n').filter(x=>/WMS管理|条码管理|成品仓条码|打印标签|批次码|码内容|实收数量|测试库|扫码作业|重置|查询/.test(x)&&x.length<=110).slice(0,19))
