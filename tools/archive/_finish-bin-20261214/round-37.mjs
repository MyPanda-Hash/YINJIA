const task=await useTaskSpace("成品仓位验证1214")
const page=task.page("p1")
const shot=async(name)=>{
 const w=await page.cdp('Browser.getWindowForTarget',{})
 if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
 await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})
}
const show=async()=>console.log((await page.snapshot()).slice(-1150))
const goto=async code=>page.goto('http://127.0.0.1:8107/#/panelx/list/'+code)
await shot('reversal')
await page.cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true})
await page.goto('http://127.0.0.1:8107/?mobile=1#/panelx/list/MOBILE_FINISH_PICK')
await page.waitForFunction(()=>!!document.querySelector('.fg-bin')||!!document.querySelector('.mh-tile'))
console.log(await page.evaluate(()=>[document.body.innerText.slice(-300),innerWidth,document.documentElement.scrollWidth]))
