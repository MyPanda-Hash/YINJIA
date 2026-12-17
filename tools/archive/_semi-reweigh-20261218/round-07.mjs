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
await tap('.mp-qty .el-button--primary')
await page.waitForFunction(()=>document.querySelector('.mp-mat')?.innerText.includes('22.8428'),undefined,{timeout:3000}).catch(()=>{})
await center('.mp-qty')
await shot('feed-12')
console.log(await page.evaluate(()=>[window.demo,document.querySelector('.mp-mat')?.innerText,document.querySelector('.mp-err')?.innerText,document.querySelector('.mp-qty .el-button--primary')?.disabled]))
