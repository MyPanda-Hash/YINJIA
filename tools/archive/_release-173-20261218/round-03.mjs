const task=await useTaskSpace('pick-main-material-20261104-batch-release-173')
const page=task.page('p1')
const w=await page.cdp('Browser.getWindowForTarget',{})
await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
await page.waitForSelector('input[type="password"]')
await page.evaluate(async()=>{
  const style=document.createElement('style')
  style.textContent='input, .el-select__selected-item {visibility:hidden !important}'
  document.head.append(style)
  await document.fonts.ready
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
})
console.log(await page.screenshot({path:new URL('login-masked.png',import.meta.url).pathname.slice(1)}))
