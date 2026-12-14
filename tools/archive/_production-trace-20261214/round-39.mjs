const task = await useTaskSpace('production-trace-1441')
const page=task.page('p1')
const shot=async (name)=>{
const w=await page.cdp('Browser.getWindowForTarget',{})
await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-prod-trace-20261214-1441/'+name+'.png'})
};await shot('final')
const query=async value=>{
 await page.fill('form input',value)
 await page.press('form input','Enter')
 await page.waitForFunction(()=>!document.querySelector('.el-loading-mask') && document.body.innerText.includes('匹配工单行'),undefined,{timeout:6000}).catch(()=>{})
 console.log(await page.evaluate(()=>[document.querySelector('form input').value,document.querySelector('aside:last-of-type')?.innerText.slice(0,60),document.querySelector('main')?.innerText.slice(0,470),document.querySelector('[role=alert]')?.innerText]))
}; await query("NO-TRACE-DOES-NOT-EXIST")
