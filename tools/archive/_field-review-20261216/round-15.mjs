const task = await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page = task.page('p1')
const normal = async () => {
  const win=await page.cdp('Browser.getWindowForTarget',{})
  if (win.windowId) await task.cdp('Browser.setWindowBounds',{windowId:win.windowId,bounds:{windowState:'normal'}})
}
const shot=async name=>{await normal();await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-field-review-20261216-2130/'+name+'.png'})}
await page.click('text="广东省惠州市大亚湾西区龙海二路303号"')
await page.waitForFunction(()=>document.body.innerText.includes('同安路'))
console.log((await page.snapshot()).split('\n').filter(s=>/龙海二路|同安路/.test(s)))
await page.evaluate(()=>{const s=document.createElement('style');s.id='privacy';s.textContent='#app, .pup-bar>span:first-child,.pup .el-table__body-wrapper,.el-dialog__title{visibility:hidden!important}';document.head.appendChild(s)})
await shot('address')
await page.evaluate(()=>document.querySelector('#privacy').remove())
