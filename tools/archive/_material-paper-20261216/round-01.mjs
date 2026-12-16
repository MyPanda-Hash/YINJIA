const name='selfmade-delete-20261216-1315'
const entry=(await listTaskSpaces()).find(s=>s.name===name)
const task=!entry?await createTaskSpace(name):entry.ownership==='user'?await claimTaskSpace(name):await useTaskSpace(name)
const page=task.page('p1')
async function shot(name){const {windowId}=await page.cdp('Browser.getWindowForTarget',{});await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}});await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-material-paper-20261216-1450/'+name+'.png'})}
await page.goto('http://localhost:5173/#/rd/selfmadeQuery')
await page.waitForFunction(()=>document.body.innerText.includes('删除选中行')||location.hash.includes('login'))
console.log((await page.snapshot()).slice(-850))
await shot('query')
