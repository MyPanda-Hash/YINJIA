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

await page.evaluate(()=>document.querySelector('.mp-qty .el-button--primary').click())
await page.waitForFunction(()=>window.demo.draft?.原物料编号==='HP-08',undefined,{timeout:3000})
console.log(await page.evaluate(()=>window.demo.draft))
await page.evaluate(()=>window.probe.router.push('/mix?wo=DEMO-18&line=1'))
await view(740)
await page.waitForFunction(()=>document.querySelector('.mp-line')?.innerText.includes('34.8428'),undefined,{timeout:4500})
await snap()
