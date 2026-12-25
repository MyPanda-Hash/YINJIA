const task=await useTaskSpace('mobile-report-withdraw-20261222')
const page=task.page('p1')
const shot=async name=>{
  const {windowId}=await page.cdp('Browser.getWindowForTarget',{})
  await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}})
  await page.screenshot({path:new URL(name+'.png',import.meta.url).pathname.slice(1)})
}
const settle=()=>page.evaluate(async()=>{await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))); await Promise.allSettled(document.getAnimations().filter(a=>a.effect.getTiming().iterations===1).map(a=>a.finished))})
const mobile=async(width=375)=>{await page.cdp('Emulation.setDeviceMetricsOverride',{width,height:812,deviceScaleFactor:1,mobile:true});await settle()}
await mobile()
const click=async (sel,i=0)=>{
 await page.snapshot({scope:'full_page'})
 await page.evaluate(([sel,i])=>{const b=document.querySelectorAll(sel)[i]; if(!b||!b.offsetHeight||b.disabled)throw Error(sel);b.click()},[sel,i])
 await settle()
}
await page.goto('http://127.0.0.1:8091/#/panelx/list/MOBILE_REPORT')
await page.waitForFunction(()=>document.querySelector('input[type="password"]')||document.querySelector('.mp-right'))
console.log((await page.snapshot({scope:'full_page'})).slice(-1150))
