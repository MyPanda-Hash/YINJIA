const task = await useTaskSpace('yinjia-workshop-20261216')
const page=task.page('p1')
const {fileURLToPath}=await import('node:url')
async function shot(name) {
 const w=await page.cdp('Browser.getWindowForTarget',{})
 if(w?.windowId) await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
 await page.screenshot({path:fileURLToPath(new URL('./'+name+'.png',import.meta.url))})
}
await page.cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true})
await page.waitForFunction(()=>document.elementFromPoint(32,178)?.closest('.mq')!=null && innerWidth===390,undefined,{timeout:4500})
console.log(await page.evaluate(()=>{[...document.querySelectorAll('.mq fieldset section')].find(el=>el.innerText.includes('222.0'))?.scrollIntoView({block:'center'});return [innerWidth,document.querySelector('.mq fieldset').innerText.slice(205,362)]}))
await shot('first-standard')
