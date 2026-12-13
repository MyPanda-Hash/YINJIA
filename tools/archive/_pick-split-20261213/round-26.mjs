const task=await useTaskSpace('YINJIA 本机服务验证 1213')
const page=task.page('p1')
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})}
await shot("local-menu")
await page.click('loc=role:button[name="生产领料申请"]')
await page.waitForFunction(()=>document.body.innerText.includes('工单开单状态'),undefined,{timeout:6000})
console.log(await page.evaluate(()=>[location.hash,document.title,document.querySelectorAll('.mp-wo-row').length,document.querySelector('.el-message--error')?.textContent]))
console.log((await page.snapshot()).split('\n').filter(l=>/工单号 \/ 产品名称|工单开单状态|查询|未开单|生产领料申请|扫工单|服务器错误/.test(l)).slice(0,12))
