const task=await useTaskSpace("成品仓位验证1214")
const page=task.page("p1")
const shot=async(name)=>{
 const w=await page.cdp('Browser.getWindowForTarget',{})
 if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
 await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})
}
const show=async()=>console.log((await page.snapshot()).slice(-1150))
const goto=async code=>page.goto('http://127.0.0.1:8107/#/panelx/list/'+code)
const origin=await page.evaluate(()=>location.origin)
if(!['http://127.0.0.1:8090','http://localhost:5173'].includes(origin)) throw Error()
if(await page.evaluate(()=>!!document.querySelector('input[placeholder="请输入登录账号"]'))){
 if(!await page.evaluate(()=>document.querySelector('form').innerText.includes('测试库'))){
 await page.click('text="YINJIA-MES"')
 await page.click('text="YINJIA-MES·测试库"')
 }
 const fs=await import('node:fs/promises')
 const fixture=(await fs.readFile('D:/workspace/yinjia/.dsh/skills/ego-browser-default/SKILL.md','utf8')).match(/账号 .(\w+). \/ .(\d+).;\*\*登录工厂/)
 if(!fixture||!await page.evaluate(()=>document.querySelector('form').innerText.includes('测试库')))throw Error()
 await page.fill('input[placeholder="请输入登录账号"]',fixture[1])
 await page.fill('input[placeholder="请输入登录密码"]',fixture[2])
 await page.click('loc=role:button[name="进入系统"]')
 await page.waitForFunction(()=>!location.hash.includes('login')||document.querySelector('.el-message--error'))
}
if(!await page.evaluate(()=>document.body.innerText.includes('测试库'))) throw Error('test only')
await page.goto(origin+'/#/panelx/list/MOBILE_FINISH_PICK')
await page.waitForFunction(()=>!!document.querySelector('.fg-bin input'))
await page.snapshot()
await page.fill('input[placeholder="成品箱码或物料编码"]','T201')
await page.click('loc=role:button[name="查询"]')
await page.waitForFunction(()=>document.body.innerText.includes('暂无已分仓记录')||!!document.querySelector('.el-alert'),undefined,{timeout:5000}).catch(()=>{})
console.log(await page.evaluate(()=>[location.href,document.querySelector('.fg-bin').innerText,document.querySelector('.fg-bin input').value]))
await shot('5173')
