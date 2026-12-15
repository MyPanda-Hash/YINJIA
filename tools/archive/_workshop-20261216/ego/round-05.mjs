const task = await useTaskSpace('yinjia-workshop-20261216')
const page=task.page('p1')
await page.cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true})
const {fileURLToPath}=await import('node:url')
async function shot(name) {
 const w=await page.cdp('Browser.getWindowForTarget',{})
 if(w?.windowId) await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
 await page.screenshot({path:fileURLToPath(new URL('./'+name+'.png',import.meta.url))})
}
await page.snapshot({scope:'full_page'})
await page.click('loc=role:button[name="首件确认"]')
await page.waitForFunction(()=>document.querySelector('.mq') && document.querySelector('.mp-result,.mp-error,.mp-muted'),undefined,{timeout:10000})
console.log((await page.snapshot()).slice(-900))
console.log(await page.evaluate(()=>[document.querySelectorAll('.mp-result').length,document.querySelector('.mq').scrollWidth,innerWidth]))
