const task=await useTaskSpace('YINJIA 本机服务验证 1213')
const page=task.page('p1')
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})}
console.log((await page.snapshot()).split('\n').filter(l=>/工厂|登录|测试库|输入账号|仓库发料|生产领料申请|进入系统|用户|密码|工单开单状态|扫工单|没有权限|访问|请求失败|错误|超时/.test(l)).slice(0,19))
console.log(await page.evaluate(()=>[location.hash, document.title,document.querySelectorAll('.mp-wo-row').length,document.body.innerText.includes("YINJIA-MES·测试库")]))
