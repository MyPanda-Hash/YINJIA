const task=await useTaskSpace('YINJIA 手机组装与成品标签 1214')
const page=task.page('p1')
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})}
const s=await page.snapshot()
if(!s.includes('YINJIA-MES·测试库')||!s.includes('系统管理员'))throw new Error('当前非本次登录的测试库管理员')
await page.click('loc=role:button[name="系统管理员"]')
await page.waitForFunction(()=>document.body.innerText.includes('退出'))
console.log((await page.snapshot()).split('\n').filter(x=>x.includes('退出')))
