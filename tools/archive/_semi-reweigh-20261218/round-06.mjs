const task=await useTaskSpace('pick-main-material-20261104')
const page=task.page('p2')
const shot=async name=>{
 const w=await page.cdp('Browser.getWindowForTarget',{})
 await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
 await page.screenshot({path:new URL(name+'.png',import.meta.url).pathname.substring(1)})
}
await page.cdp('Emulation.setDeviceMetricsOverride',{width:405,height:900,deviceScaleFactor:1,mobile:true})
const snap=async()=>console.log((await page.snapshot({scope:'full_page'})).split('\n').filter(x=>/记入本秤|台车|净重|确认整锅|扫码|扫物料|[0-9] kg|[0-9]kg|查询|续称|撤回上一秤|实投|实发|水分|写入/.test(x)).join('\n'))
console.log(await page.evaluate(()=>[window.demo,document.querySelector('input[placeholder="扫物料码或输入物料编码"]').value]))
await page.press('input[placeholder="扫物料码或输入物料编码"]','Enter')
await page.waitForFunction(()=>document.querySelector('.mp-qty,.mp-err'),undefined,{timeout:2500}).catch(()=>{})
await snap()
console.log(await page.evaluate(()=>document.querySelector('.mp-err')?.innerText))
