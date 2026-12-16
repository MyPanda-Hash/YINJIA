const task=await useTaskSpace('selfmade-delete-20261216-1315')
const page=task.page('p1')
async function shot(name){const {windowId}=await page.cdp('Browser.getWindowForTarget',{});await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}});await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-material-paper-20261216-1450/'+name+'.png'})}
await page.click('form .el-select')
await page.waitForFunction(()=>document.body.innerText.includes('YINJIA-MES·测试库'))
console.log((await page.snapshot()).split('\n').filter(l=>l.includes('测试库')||l.includes('请输入登录')||l.includes('请输入账号')))
