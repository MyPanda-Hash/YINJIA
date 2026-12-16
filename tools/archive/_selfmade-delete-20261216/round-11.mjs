const task = await useTaskSpace('selfmade-delete-20261216-1315')
const page = task.page('p1')
async function snap(name) {
  const {windowId}=await page.cdp('Browser.getWindowForTarget',{})
  await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}})
  const {fileURLToPath}=await import('node:url')
  await page.screenshot({path:fileURLToPath(new URL(name+'.png',import.meta.url))})
}
await snap('all-confirm')
await page.click('loc=role:button[name="取消"]')
await page.waitForSelector('.el-message-box',{state:'hidden'})
await page.click('.smq-page .el-table__body tr:nth-child(2) .el-button--danger')
await page.waitForSelector('.el-message-box')
console.log(await page.evaluate(()=>document.querySelector('.el-message-box').innerText))
