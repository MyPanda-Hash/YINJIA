const task=await useTaskSpace('selfmade-delete-20261216-1315')
const page=task.page('p1')
async function shot(name){const {windowId}=await page.cdp('Browser.getWindowForTarget',{});await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}});await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-material-paper-20261216-1450/'+name+'.png'})}
await page.goto('http://127.0.0.1:18148/#/rd/selfmadeEntry')
await page.waitForFunction(()=>document.querySelector('.sme-card,form .el-select'))
console.log(await page.evaluate(()=>[location.hash,document.querySelector('script[type=module]')?.src]))
console.log((await page.snapshot()).slice(-650))
