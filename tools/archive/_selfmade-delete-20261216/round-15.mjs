const task = await useTaskSpace('selfmade-delete-20261216-1315')
const page = task.page('p1')
async function snap(name) {
  const {windowId}=await page.cdp('Browser.getWindowForTarget',{})
  await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}})
  const {fileURLToPath}=await import('node:url')
  await page.screenshot({path:fileURLToPath(new URL(name+'.png',import.meta.url))})
}
await snap('en')
await page.click('.el-message-box .el-button >> nth=0')
await page.waitForSelector('.el-message-box',{state:'hidden'})
console.log((await page.snapshot()).split('\n').filter(l=>l.includes('language')||l.includes('Language')||l.includes('切换语言')).slice(0,5))
