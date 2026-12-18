const task=await useTaskSpace('pick-main-material-20261104')
const page=task.page('p1')
const {fileURLToPath}=await import('node:url')
const shot=async name=>{
 const {windowId}=await page.cdp('Browser.getWindowForTarget',{})
 await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}})
 await page.evaluate(async()=>{await document.fonts.ready; await Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations===1).map(a=>a.finished.catch(()=>{})))})
 await page.screenshot({path:fileURLToPath(new URL(name+'.png',import.meta.url))})
}
const view=async height=>page.cdp('Emulation.setDeviceMetricsOverride',{width:430,height,deviceScaleFactor:1.5,mobile:true})
const snap=async()=>console.log((await page.snapshot({scope:'full_page'})).slice(-1500))

console.log(await page.evaluate(()=>{
 const button=document.querySelector('.mc-doc-l5 button'),rc=button?.getBoundingClientRect()
 return {url:location.href,type:document.contentType, root:document.querySelector('#app')?.outerHTML.slice(0,220),btn:button?.outerHTML.slice(0,170),under:rc?document.elementFromPoint(rc.x+30,rc.y+12)?.outerHTML.slice(0,90):null,route:document.querySelector('#app')?.__vue_app__?.config.globalProperties.$route?.path,attrs:document.getElementsByTagName('meta').length}
}))
await snap()
