const task=await useTaskSpace('pick-main-material-20261104')
const page=task.page('p2')
const shot=async name=>{
 const w=await page.cdp('Browser.getWindowForTarget',{})
 await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
 await page.screenshot({path:new URL(name+'.png',import.meta.url).pathname.substring(1)})
}
await page.cdp('Emulation.setDeviceMetricsOverride',{width:405,height:900,deviceScaleFactor:1,mobile:true})
const snap=async()=>console.log((await page.snapshot({scope:'full_page'})).split('\n').filter(x=>/记入本秤|台车|净重|确认整锅|扫码|扫物料|[0-9] kg|[0-9]kg|查询|续称|撤回上一秤|实投|实发|水分|写入/.test(x)).join('\n'))
const tap=async selector=>{const ok=await page.evaluate(s=>{const els=document.querySelectorAll(s);if(els.length!==1||els[0].disabled)return false;els[0].click();return true},selector);if(!ok)throw Error(selector)}
const scale=async (value,selector)=>{await page.evaluate(v=>window.demo.kg=v,value);await page.waitForFunction(([v,s])=>v===0?document.querySelector(s+'-num')?.innerText==='—':document.querySelector(s+'.live '+s+'-num')?.innerText===v+' kg',[value,selector],{timeout:4200})}
const center=async s=>page.evaluate(sel=>document.querySelector(sel)?.scrollIntoView({block:'center'}),s)
await page.press('body','Escape')
await page.evaluate(()=>location.hash='#/panelx/list/MOBILE_PICK/doc?id=321')
await page.waitForFunction(()=>document.body.innerText.includes('477.343211'),undefined,{timeout:3500}).catch(()=>{})
await snap()
console.log(await page.evaluate(()=>document.querySelector('.mp')?.innerText.slice(-510)))
