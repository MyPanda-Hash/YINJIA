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

await setWeight('10')
await page.waitForFunction(()=>document.querySelector('.mp-accepted'))
await bottom()
await page.evaluate(()=>document.querySelector('.mt-now').click())
const feedback=async n=>{
 const res=await check()
 assert.equal(res.allowed,n>=9.7&&n<=10.3)
 assert.doesNotMatch(res.line,/±|允许范围|投料误差|9\.7–10\.3/)
 assert.match(res.line,/工艺比例 12.05%/)
 assert.equal(res.errors.length,0)
 assert.ok(res.overflow<=res.width)
 console.log(n,res.allowed)
}
for(const n of [9.69,9.7,10,10.3,10.31]){
 await page.evaluate(q=>{window.probe.total=Math.round(1000*q);[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='刷新').click()},n)
 await page.waitForFunction(q=>document.querySelector('.mp-q-row:nth-of-type(2) b')?.innerText===String(q),n,{timeout:3000})
 await feedback(n)
 await bottom()
 if(n===9.7)await shot('hidden-ok')
}
await shot('hidden-no')
await page.evaluate(()=>document.querySelector('.mt-adjust').click())
await mobile(320,830)
await feedback(10.31)
await shot('hidden-time')
await page.evaluate(async()=>{
 const modules=[...new Set(performance.getEntriesByType('resource').map(r=>new URL(r.name)).filter(u=>u.pathname==='/src/i18n/index.js').map(String))]
 window.probe.lang=async lang=>{for(const url of modules){const mod=await import(url);await mod.ensureLocalePack(lang);mod.i18n.global.locale.value=lang}}
})
for(const l of ['en','ja','zh-CN']){
 await page.evaluate(async lang=>{await window.probe.lang(lang);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))},l)
 const text=await page.evaluate(()=>[document.querySelector('.mt-label').innerText,document.querySelector('.mp-foot-note')?.innerText,document.querySelector('.mp-line').innerText].join(' '))
 assert.doesNotMatch(text,/±|允许范围|Allowed range|許容範囲|9\.7–10\.3/)
 console.log(text.slice(0,115))
}
