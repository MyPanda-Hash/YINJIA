const task=await useTaskSpace('YINJIA 成品打码 1214')
const page=task.page('p1')
const w=await page.cdp('Browser.getWindowForTarget',{})
if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
await page.cdp('Emulation.setDeviceMetricsOverride',{width:390,height:1000,deviceScaleFactor:1,mobile:true})
const shot=async name=>page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})
await page.evaluate(()=>document.querySelector('.fg-confirm .el-button').click())
await page.waitForFunction(()=>!document.querySelector('.fg-proof'))
await page.evaluate(()=>document.querySelector('.fg-fields input[type=radio][value=page]').click())
await page.waitForFunction(()=>document.querySelector('.fg-fields input[type=radio]:checked')?.value==='page')
const choose=async (i,val)=>{
 await page.evaluate(n=>document.querySelectorAll('.fg-fields .el-select__wrapper')[n].click(),i)
 await page.waitForFunction(v=>[...document.querySelectorAll('.el-select-dropdown__item')].some(e=>e.offsetWidth&&e.innerText.trim()===v),val)
 await page.evaluate(v=>[...document.querySelectorAll('.el-select-dropdown__item')].find(e=>e.offsetWidth&&e.innerText.trim()===v).click(),val)
}
await choose(0,'75 × 100 mm')
await choose(1,'原版无二维码')
await page.evaluate(()=>document.querySelector('.fg-next').click())
await page.waitForFunction(()=>document.querySelector('.fg-proof img')?.naturalWidth>0)
console.log(await page.evaluate(()=>[[...document.querySelectorAll('.fg-proof img')].map(x=>[x.naturalWidth,x.naturalHeight]),document.querySelector('.fg-confirm').innerText,document.querySelector('.fg-confirm button.el-button--primary').disabled]))
await page.waitForFunction(()=>document.querySelector('.fg-proof img')?.naturalWidth>0&&document.querySelector('.fg-proof')?.closest('.el-overlay')?.getAnimations({subtree:true}).length===0)
await page.waitForFunction(()=>!document.getAnimations().some(a=>a.playState==='running'&&a.effect.getTiming().iterations!==Infinity),undefined,{timeout:3500}).catch(()=>{})
await shot('large-preview')
// Only exercise browser pagination. Substitute preview images, never persist a carton or use a printer.
if(!await page.evaluate(()=>location.origin==='http://127.0.0.1:8098'&&document.querySelector('.fg-fields input[type=radio]:checked')?.value==='page'&&!!document.querySelector('.fg-proof img'))) throw Error('local preview only')
await page.evaluate(()=>{
 const old=XMLHttpRequest.prototype.open, original=window.print
 window.__labelsPreview={n:0}
 XMLHttpRequest.prototype.open=function(method,url,...args){
   if(method.toUpperCase()==='POST'&&String(url).includes('/finishLabel/')){
     if(!String(url).endsWith('/finishLabel/print'))throw Error('unexpected request')
     window.__labelsPreview.n++
     return old.call(this,method,String(url).replace('/finishLabel/print','/finishLabel/preview'),...args)
   }
   return old.call(this,method,url,...args)
 }
 window.print=()=>{
   window.__labelsPreview.pages=[...document.querySelectorAll('#yj-print-host .fg-label-print')].map(img=>[img.naturalWidth,img.naturalHeight])
   window.__labelsPreview.pageSize=document.querySelector('#yj-print-host style')?.textContent?.match(/size:([^;]+)/)?.[1]
   window.dispatchEvent(new Event('afterprint'))
   window.print=original
   XMLHttpRequest.prototype.open=old
 }
 if(window.print===original||XMLHttpRequest.prototype.open===old)throw Error('qa intercept required')
 document.querySelector('.fg-confirm .el-button--primary').click()
})
await page.waitForFunction(()=>!!window.__labelsPreview?.pages&&document.querySelectorAll('.fg-history').length===0)
console.log(await page.evaluate(()=>[window.__labelsPreview,document.querySelector('.fg-totals').innerText]))
