const task = await useTaskSpace('production-trace-1441')
const page=task.page('p1')
await page.click('text=只看有记录的环节')
await page.waitForFunction(()=>!document.querySelector('main').innerText.includes('灌料记录'))
const shot=async (name)=>{
const w=await page.cdp('Browser.getWindowForTarget',{})
await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-prod-trace-20261214-1441/'+name+'.png'})
}
await shot('order')
await page.click('@105')
console.log((await page.snapshot()).slice(-460))
