const task=await useTaskSpace('YINJIA 本机服务验证 1213')
const page=task.page('p1')
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})}
console.log(await page.evaluate(()=>[document.querySelectorAll('.mp-wo-row').length, document.body.innerText.match(/.{0,10}(错误|异常|失败|无效|权限).{0,50}/g)?.slice(0,2)]))
await page.fill('input[placeholder="工单号 / 产品名称"]','GD-2026-11-0017');await page.click('loc=role:button[name="查询"]')
await page.waitForFunction(()=>document.querySelectorAll('.mp-wo-row').length<10)
console.log((await page.snapshot()).split('\n').filter(l=>/0017|请领|#2|已结案|排产|未开单|错误|失败|无效/.test(l)).slice(0,20))
