const task=await useTaskSpace('YINJIA 本机服务验证 1213')
const page=task.page('p1')
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})}
console.log((await page.snapshot()).split('\n').filter(l=>/仓库发料|待发料|部分发料|发齐项数|测试库|提交请领|错误|失败|异常|未完成|已完成|无效|系统管理员/.test(l)).slice(0,18))
await page.click('loc=role:button[name="系统管理员"]');console.log((await page.snapshot()).split('\n').filter(l=>/退出|登出/.test(l)))
