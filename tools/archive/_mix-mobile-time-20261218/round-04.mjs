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

if(!await page.evaluate(()=>!!window.probe))throw Error('no test')
console.log(await check())
await page.evaluate(()=>{document.querySelector('.mt-parts input[type="date"]').value='2026-12-16';document.querySelector('.mt-parts input[type="date"]').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.mt-parts input[type="date"]').dispatchEvent(new Event('change',{bubbles:true}))})
assert.match((await check()).now,/^2026-12-16/)
await page.evaluate(()=>document.querySelector('.mt-now').click())
await page.waitForFunction(()=>!document.querySelector('.mt-parts'))
await bottom()
await shot('blocked')
for (const n of [9.69,9.7,10,10.3,10.31]) {
 await page.evaluate(q=>{window.probe.total=Math.round(1000*q);[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='刷新').click()},n)
 await page.waitForFunction(q=>document.querySelector('.mp-q-row:nth-of-type(3) b')?.innerText===String(q),n,{timeout:2500})
 const result=await check()
 assert.equal(result.allowed,n>=9.7&&n<=10.3)
 console.log(n,result.allowed)
 await bottom()
 if(n===9.7)await shot('lower')
}
await page.evaluate(()=>document.querySelector('.mt-adjust').click())
await mobile(320,810)
console.log(await check())
await shot('compact')
