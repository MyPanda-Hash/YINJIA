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

await shot('time')
console.log(await check())
await page.click('loc=css:button[aria-label="收起 开始时间"]')
await bottom()
await shot('good')
const change=async total=>{
 await page.evaluate(n=>{window.probe.total=n;document.querySelector('.mp-head button, .mp-bar button:last-child')?.tagName;[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='刷新').click()},total)
 await page.waitForFunction(n=>document.querySelector('.mp-line').innerText.includes(String(n/1000)),total)
 await bottom()
}
await change(10300)
assert.ok((await check()).allowed)
await change(10310)
assert.equal((await check()).allowed,false)
await shot('over')
await mobile(320,700)
console.log(await check())
await shot('narrow')
