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
const bottom=async()=>page.evaluate(()=>document.querySelector('.mp-foot').scrollIntoView({block:'end'}))
const check=async()=>page.evaluate(()=>({now:document.querySelector('.mt-value').innerText,allowed:!document.querySelector('.mp-foot-btn').disabled,line:document.querySelector('.mp-line').innerText.replaceAll('\n',' '),width:innerWidth,overflow:document.querySelector('#app').scrollWidth,errors:window.probe.errors}))
const setWeight=async (s)=>page.evaluate(q=>{const el=document.querySelector('.mp-weight input');el.value=q;el.dispatchEvent(new Event('input',{bubbles:true}))},s)

const mobile=async(width=390,height=780)=>{
  await page.cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true})
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
  await bottom()
}
await mobile()

console.log(await page.evaluate(async()=>{
 const modules=[...new Set(performance.getEntriesByType('resource').map(r=>new URL(r.name)).filter(u=>u.pathname==='/src/i18n/index.js').map(String))]
 const results=[]
 for(const url of modules){
  const mod=await import(url)
  await mod.ensureLocalePack('en')
  mod.i18n.global.locale.value='en'
  results.push([url,mod.tt('允许范围')])
 }
 window.probe.allLanguages=async code=>{for(const url of modules){const mod=await import(url);await mod.ensureLocalePack(code);mod.i18n.global.locale.value=code}}
 return results
}))
for(const l of ['en','ja','zh-CN']){
 await page.evaluate(async code=>{await window.probe.allLanguages(code);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))},l)
 await bottom()
 console.log(l,await page.evaluate(()=>[document.querySelector('.mt-label').innerText,document.querySelector('.mp-range').innerText,document.querySelector('.mp-foot-note')?.innerText,window.probe.errors]))
}
