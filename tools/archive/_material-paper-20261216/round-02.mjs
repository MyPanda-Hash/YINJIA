const task=await useTaskSpace('selfmade-delete-20261216-1315')
const page=task.page('p1')
async function shot(name){const {windowId}=await page.cdp('Browser.getWindowForTarget',{});await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}});await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-material-paper-20261216-1450/'+name+'.png'})}
await page.goto('http://localhost:5173/#/rd/selfmadeEntry')
await page.waitForFunction(()=>document.querySelector('.sme-card')||location.hash.includes('login'))
console.log((await page.snapshot()).slice(-1020))
await shot('entry-empty')
