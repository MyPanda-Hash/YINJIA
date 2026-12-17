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
const lang=async locale=>page.evaluate(async l=>{
for(const src of new Set(performance.getEntriesByType('resource').filter(x=>x.name.includes('/src/i18n/index.js')).map(x=>x.name))) {
const {i18n,ensureLocalePack}=await import(src);await ensureLocalePack(l);i18n.global.locale.value=l
}
await new Promise(resolve=>requestAnimationFrame(resolve))
return document.querySelector('.sd-totals,.mp-scale')?.innerText
},locale)
await page.evaluate(()=>{demo.feeds.splice(1);demo.kg=10;location.hash='#/panelx/list/MOBILE_MIX_SCAN/doc?wo=DEMO-18&line=1'})
await page.waitForFunction(()=>document.querySelector('.mp-line')?.innerText.includes('22.8428'))
const el='input[placeholder="扫物料码或输入物料编码"]'
await page.fill(el,'A-58-01|LOT');await page.press(el,'Enter')
await page.waitForFunction(()=>document.querySelector('.mp-qty'))
for (const l of ['en','ja','zh-CN']) {
 console.log(l,await lang(l))
 await center('.mp-qty')
 await page.waitForFunction(()=>[...document.getAnimations()].every(x=>x.playState!=='running'||x.effect.getTiming().iterations===Infinity),undefined,{timeout:1800}).catch(()=>{})
 await shot('resume-'+l)
 console.log(await page.evaluate(()=>[document.querySelector('.mp-mat').innerText,document.querySelector('.mp-qty')?.innerText]))
}
