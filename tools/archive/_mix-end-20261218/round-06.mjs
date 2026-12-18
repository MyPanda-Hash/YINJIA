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
console.log(await page.evaluate(()=>[window.probe.calls.slice(-7),window.probe.errors,document.querySelector('.mp-err')?.innerText,document.querySelector('.mp-head button')?.outerHTML]))
console.log((await page.snapshot({ scope:'full_page' })).slice(0,440),await values())
