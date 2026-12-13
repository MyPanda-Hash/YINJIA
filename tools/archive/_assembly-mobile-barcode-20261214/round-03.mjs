const task=await useTaskSpace('YINJIA 手机组装与成品标签 1214')
const page=task.page('p1')
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})}
const fs=await import('node:fs/promises')
const guide=await fs.readFile('D:/workspace/yinjia/.dsh/skills/ego-browser-default/SKILL.md','utf8')
const fixture=guide.match(/账号 .(\w+). \/ .(\d+).;\*\*登录工厂/)
if (!fixture||!await page.evaluate(()=>location.origin==='http://localhost:5173'&&document.body.innerText.includes('YINJIA-MES·测试库'))) throw new Error('只允许本机测试工厂')
await page.fill('input[placeholder="请输入登录账号"]',fixture[1])
await page.fill('input[placeholder="请输入登录密码"]',fixture[2])
await page.click('loc=role:button[name="进入系统"]')
await page.waitForFunction(()=>location.hash!=='#/login'||!!document.querySelector('.el-message--error'),undefined,{timeout:5000})
console.log(await page.evaluate(()=>[location.hash,document.title,document.querySelector('.el-message--error')?.textContent]))

console.log((await page.snapshot()).split('\n').filter(x=>x.includes('工单')||x.includes('测试库')||x.includes('工序报工')||x.includes('物料')).slice(-12))
