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

const {default:assert}=await import('node:assert/strict')
const values=async()=>page.evaluate(()=>[...document.querySelectorAll('.mt-value')].map(n=>n.innerText))
const clock=async()=>page.evaluate(()=>{const d=new Date(), two=n=>String(n).padStart(2,'0');return [d.getFullYear(),two(d.getMonth()+1),two(d.getDate())].join('-')+' '+two(d.getHours())+':'+two(d.getMinutes())})
const bottom=async()=>page.evaluate(()=>document.querySelector('.mp-foot').scrollIntoView({block:'end'}))
const inputValues=async()=>page.evaluate(()=>[...document.querySelectorAll('.mt-parts input')].map(n=>n.value))
await page.cdp('Emulation.setDeviceMetricsOverride',{width:390,height:790,deviceScaleFactor:1,mobile:true})
await page.evaluate(async()=>{
 const modules=[...new Set(performance.getEntriesByType('resource').map(r=>new URL(r.name)).filter(u=>u.pathname==='/src/i18n/index.js').map(String))]
 window.probe.lang=async lang=>{for(const url of modules){const mod=await import(url);await mod.ensureLocalePack(lang);mod.i18n.global.locale.value=lang}}
})
for (const [lang,word] of [['en','manually'],['ja','手動'],['zh-CN','手动选择']]){
 const state=await page.evaluate(async l=>{await window.probe.lang(l);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const p=document.querySelector('.mp-param'); return [p.nextElementSibling.innerText,p.querySelectorAll('.mt-now').length,window.probe.errors]},lang)
 console.log(state)
 assert.ok(state[0].includes(word))
 assert.equal(state[1],1)
 assert.deepEqual(state[2],[])
}
