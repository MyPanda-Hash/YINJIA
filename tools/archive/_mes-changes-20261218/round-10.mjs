const task=await useTaskSpace('pick-main-material-20261104')
const page=task.page('p1')
const {fileURLToPath}=await import('node:url')
const view=async height=>page.cdp('Emulation.setDeviceMetricsOverride',{width:430,height,deviceScaleFactor:1,mobile:true})
const snap=async()=>console.log((await page.snapshot({scope:'full_page'})).slice(-1700))
const shot=async name=>{
 const {windowId}=await page.cdp('Browser.getWindowForTarget',{})
 await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}})
 await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations===1).map(a=>a.finished.catch(()=>{})))})
 await page.screenshot({path:fileURLToPath(new URL('view-'+name+'.png',import.meta.url))})
}
const align=async selector=>page.evaluate(sel=>{
 const e=document.querySelector(sel).closest('section')
 e.scrollIntoView()
 for(let p=e.parentElement;p;p=p.parentElement)if(p.scrollTop>1){p.scrollBy(0,-55);break}
 return [e.getBoundingClientRect().top,e.offsetHeight]
},selector)

await view(510)
console.log(await align('.weigh-history'))
await shot('feed')
console.log(await page.evaluate(()=>window.probe.errors))
