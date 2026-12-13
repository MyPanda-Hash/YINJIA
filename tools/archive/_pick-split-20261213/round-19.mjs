const task=await useTaskSpace('YINJIA 领料发料分岗 20261213')
const page=task.page('p1')
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})}
await page.click('text="已完成"');console.log((await page.snapshot()).split('\n').filter(l=>l.includes('LL-TEST-001')))
await page.click("text=LL-TEST-001");await page.waitForFunction(()=>document.body.innerText.includes("发料明细"));await page.cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true})
console.log(await page.evaluate(()=>[innerWidth,document.documentElement.scrollWidth,document.body.innerText.slice(163,387)]))
await shot('mobile-issue');await page.cdp('Emulation.clearDeviceMetricsOverride',{})
