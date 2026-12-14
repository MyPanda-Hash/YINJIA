const task=await useTaskSpace('YINJIA 成品打码 1214')
const page=task.page('p1')
const w=await page.cdp('Browser.getWindowForTarget',{})
if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
await page.cdp('Emulation.setDeviceMetricsOverride',{width:1440,height:950,deviceScaleFactor:1,mobile:true})
const shot=async name=>page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})
await page.goto('http://127.0.0.1:8098/?mobile=0#/panelx/list/FINISH_IN?docNo=FI-2026-11-0005')
await page.waitForFunction(()=>document.title.includes('入库') && document.body.innerText.includes('FI-2026-11-0005'),undefined,{timeout:5500})
console.log(await page.evaluate(()=>[location.hash,document.title,[...document.querySelectorAll('button')].filter(e=>/打码|打印|更多/.test(e.innerText)).map(e=>[e.innerText,e.disabled,e.offsetWidth])]))
await page.waitForFunction(()=>[...document.querySelectorAll('.act-name')].some(n=>n.innerText==='成品打码'))
await page.evaluate(()=>[...document.querySelectorAll('.act-name')].find(n=>n.innerText==='成品打码').click())
await page.waitForFunction(()=>!!document.querySelector('.finish-page.embedded .fg-totals')||!!document.querySelector('.el-message'),undefined,{timeout:4800})
console.log(await page.evaluate(()=>[document.querySelector('.finish-page.embedded .fg-totals')?.innerText,document.querySelector('.el-message')?.textContent,document.querySelector('.fg-fields input[type=radio]:checked')?.value]))
await page.evaluate(()=>{
 const fill=(e,v)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,v);for(const name of ['input','change']) e.dispatchEvent(new Event(name,{bubbles:true}))}
 const fields=document.querySelectorAll('.fg-fields input')
 fill(fields[5],'2026-11-10')
 fill(fields[8],'25')
 document.querySelector('.fg-next').scrollIntoView({block:'end'})
})
await page.waitForFunction(()=>document.querySelector('.fg-plan')&&!document.querySelector('.fg-next').disabled)
console.log(await page.evaluate(()=>[document.querySelector('.fg-plan').innerText,document.querySelector('.fg-next').getBoundingClientRect().bottom,innerWidth,document.documentElement.scrollWidth]))
await page.waitForFunction(()=>!document.querySelector('.finish-page .el-loading-mask')&&!document.querySelector('.finish-page').closest('.el-overlay').getAnimations({subtree:true}).some(a=>a.playState==='running'&&a.effect.getTiming().iterations!==Infinity))
await page.evaluate(()=>{const style=document.createElement('style');style.id='qa-privacy';style.textContent='body > #app{opacity:0!important}';document.head.appendChild(style)})
await shot('pc-receipt')
await page.evaluate(()=>document.getElementById('qa-privacy').remove())
await page.evaluate(()=>document.querySelector('.fg-next').click())
await page.waitForFunction(()=>document.querySelector('.fg-proof img')?.naturalWidth>0)
console.log(await page.evaluate(()=>[[...document.querySelectorAll('.fg-proof img')].map(x=>[x.naturalWidth,x.naturalHeight]),document.querySelector('.fg-confirm').innerText,document.querySelector('.fg-confirm button.el-button--primary').disabled]))
await page.waitForFunction(()=>document.querySelector('.fg-proof img')?.naturalWidth>0&&document.querySelector('.fg-proof')?.closest('.el-overlay')?.getAnimations({subtree:true}).length===0)
await page.waitForFunction(()=>!document.getAnimations().some(a=>a.playState==='running'&&a.effect.getTiming().iterations!==Infinity),undefined,{timeout:3500}).catch(()=>{})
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
