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
const input='input[placeholder="扫物料码或输入物料编码"]'
await page.fill(input,'0@HP-08@LOT@50000');await page.press(input,'Enter')
await page.waitForFunction(()=>document.querySelector('.mp-qty input'))
await center('.mp-qty')
await page.waitForFunction(()=>[...document.getAnimations()].every(x=>x.playState!=='running'||x.effect.getTiming().iterations===Infinity),undefined,{timeout:2200}).catch(()=>{})
await shot('issue')
console.log(await page.evaluate(()=>[document.querySelector('.mp-qty input').value,document.querySelector('.sci')?.innerText]))
await page.fill('.mp-qty input','12.0491444')
await page.press('.mp-qty input','Tab')
await tap('.mp-qty .el-button--primary')
await page.waitForFunction(()=>demo.draft?.原物料编号==='HP-08',undefined,{timeout:2500})
console.log(await page.evaluate(()=>demo.draft))
await page.evaluate(()=>location.hash='#/panelx/list/MOBILE_SEMI_PRINT/doc?docNo=PL-DEMO&from=mix')
await page.waitForFunction(()=>document.querySelector('.sd-totals')?.innerText.includes('46.8428'))
for(const lang of ['en','ja','zh-CN']){
 await page.evaluate(async l=>{const m=await import('/src/i18n/index.js');await m.ensureLocalePack(l);m.i18n.global.locale.value=l},lang)
 await center('.sd-scale')
 console.log(await page.evaluate(()=>document.querySelector('.sd-totals')?.innerText))
 await shot('reweigh-'+lang)
}
