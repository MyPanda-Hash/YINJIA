const task=await useTaskSpace('selfmade-delete-20261216-1315')
const page=task.page('p1')
async function shot(name){const {windowId}=await page.cdp('Browser.getWindowForTarget',{});await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}});await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-material-paper-20261216-1450/'+name+'.png'})}
await shot('inv-paper')
await page.click('.el-message-box .el-button--primary')
await page.waitForFunction(()=>window.printed)
console.log(await page.evaluate(()=>[document.querySelector('#yj-print-host style').textContent.slice(0,47),document.querySelectorAll('.id-sheet').length,[...document.querySelectorAll('.id-sheet img')].map(i=>i.naturalWidth)]))
await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')))
