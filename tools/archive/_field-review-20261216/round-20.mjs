const task = await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page = task.page('p1')
const normal = async () => {
  const win=await page.cdp('Browser.getWindowForTarget',{})
  if (win.windowId) await task.cdp('Browser.setWindowBounds',{windowId:win.windowId,bounds:{windowState:'normal'}})
}
const shot=async name=>{await normal();await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-field-review-20261216-2130/'+name+'.png'})}
await page.goto('http://127.0.0.1:5174/#/dashboard')
const injected=await page.cdp('Page.addScriptToEvaluateOnNewDocument',{source:`
 if(location.origin==='http://127.0.0.1:5174'){
   window.YjNative={getBaseUrl:()=>location.origin}
   const read=Storage.prototype.getItem
   Storage.prototype.getItem=function(key){return key==='mes_mobile_mode'?'0':read.call(this,key)}
 }`})
try{
 await page.reload()
 await page.waitForFunction(()=>location.hash==='#/m'&&document.body.innerText.includes('自制料制程拍照'),null,{timeout:9000}).catch(()=>{})
 const state=await page.evaluate(()=>({url:location.hash,native:!!window.YjNative,mode:localStorage.getItem('mes_mobile_mode'),photo:document.body.innerText.includes('自制料制程拍照'),home:document.querySelector('.mh')?.outerHTML.slice(0,105)}))
 console.log(state,(await page.snapshot()).slice(0,290))
 if(state.photo&&state.url==='#/m')await shot('mobile')
}finally{
 await page.cdp('Page.removeScriptToEvaluateOnNewDocument',{identifier:injected.identifier})
 await page.goto('http://127.0.0.1:5174/#/dashboard')
 await page.reload()
}
