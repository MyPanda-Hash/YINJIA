const task=await useTaskSpace('pick-main-material-20261104')
const page=task.page('p1')
const {fileURLToPath}=await import('node:url')
const shot=async name=>{
 const {windowId}=await page.cdp('Browser.getWindowForTarget',{})
 await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}})
 await page.evaluate(async()=>{await document.fonts.ready; await Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations===1).map(a=>a.finished.catch(()=>{})))})
 await page.screenshot({path:fileURLToPath(new URL(name+'.png',import.meta.url))})
}
const view=async height=>page.cdp('Emulation.setDeviceMetricsOverride',{width:430,height,deviceScaleFactor:1.5,mobile:true})
const snap=async()=>console.log((await page.snapshot({scope:'full_page'})).slice(-1500))

await view(900)
await page.evaluate(()=>{const el=document.querySelector('.mc-doc-l5 button');if(el?.innerText.trim()==='继续复称') el.click()})
await page.waitForFunction(()=>document.querySelector('.sd-scale.live')?.innerText.includes('16.8428'),undefined,{timeout:5500}).catch(()=>{})
console.log(await page.evaluate(()=>[document.querySelector('#app').__vue_app__.config.globalProperties.$route.path,document.querySelector('.sd')?.innerText?.slice(-350),window.sample.errors.slice(-2)]))
await snap()
