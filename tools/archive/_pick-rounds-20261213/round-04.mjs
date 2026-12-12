const task = await useTaskSpace('pick-main-material-20261104')
const page=task.page('p1')
if(!await page.evaluate(()=>document.body.innerText.includes("YINJIA-MES·测试库"))) throw Error("Only YJ_TEST")
await page.cdp('Emulation.setDeviceMetricsOverride',{width:414,height:896,deviceScaleFactor:1,mobile:true})
await page.goto('http://localhost:5173/#/panelx/list/MOBILE_PICK/doc?id=3013')
await page.waitForTimeout(2300)
console.log(await page.evaluate(()=>[document.body.innerText.slice(-530),[...document.querySelectorAll('.mp input')].map(i=>[i.placeholder,i.type])]))
async function shot(file) {
 const w=await page.cdp('Browser.getWindowForTarget',{})
 await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
 await page.waitForTimeout(500)
 await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-pick-20261212-2235/'+file+'.png'})
}
await shot('partial')
