const task=await useTaskSpace('YINJIA 手机组装与成品标签 1214')
const page=task.page('p1')
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})}
const snap=await page.snapshot()
if(!snap.includes('YINJIA-MES·测试库')||!snap.includes('成品仓条码管理'))throw new Error('只核对测试库条码管理')
console.log(await page.evaluate(()=>{const nodes=[...document.querySelectorAll('*')].filter(n=>n.children.length===0 && n.textContent.trim()==='打印标签');return nodes.map(n=>[n.outerHTML.slice(0,160),n.parentElement.outerHTML.slice(0,185),n.getBoundingClientRect().width])}))
await page.evaluate(()=>{const css=document.createElement('style');css.id='qa-privacy';css.textContent='.el-table__body td:not(:nth-child(1)):not(:nth-child(2)):not(:nth-child(4)) > *, .el-table__footer td > *{visibility:hidden!important}';document.head.append(css)})
await shot('finish-barcodes')
await page.evaluate(()=>document.querySelector('#qa-privacy')?.remove())
