const task=await useTaskSpace('YINJIA 手机组装与成品标签 1214')
const page=task.page('p1')
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})}
await page.cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true})
await page.cdp('Emulation.setUserAgentOverride',{userAgent:'Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'})
await page.reload()
await page.waitForFunction(()=>document.body.innerText.includes('提交报工')||document.body.innerText.includes('进入系统'))
console.log(await page.evaluate(()=>({viewport:[innerWidth,innerHeight,document.body.scrollWidth], path:location.hash,test:document.body.innerText.includes('测试库')})))
console.log((await page.snapshot()).slice(0,1120))
