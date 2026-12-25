const task=await useTaskSpace('mobile-report-withdraw-20261222')
const page=task.page('p1')
const shot=async name=>{
  const {windowId}=await page.cdp('Browser.getWindowForTarget',{})
  await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}})
  await page.screenshot({path:new URL(name+'.png',import.meta.url).pathname.slice(1)})
}
const settle=()=>page.evaluate(async()=>{await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))); await Promise.allSettled(document.getAnimations().filter(a=>a.effect.getTiming().iterations===1).map(a=>a.finished))})
const mobile=async(width=375)=>{await page.cdp('Emulation.setDeviceMetricsOverride',{width,height:812,deviceScaleFactor:1,mobile:true});await settle()}
await mobile()
const click=async (sel,i=0)=>{
 await page.snapshot({scope:'full_page'})
 await page.evaluate(([sel,i])=>{const b=document.querySelectorAll(sel)[i]; if(!b||!b.offsetHeight||b.disabled)throw Error(sel);b.click()},[sel,i])
 await settle()
}
if(!(await page.snapshot({scope:'full_page'})).includes('YINJIA-MES·测试库') || !(await page.url()).startsWith('http://127.0.0.1:8091/#/login')) throw Error('需要在本机测试账套验证')
const fs=await import('node:fs/promises')
const guide=await fs.readFile('D:/workspace/yinjia/.dsh/skills/ego-browser-default/SKILL.md','utf8')
const [,u,p]=guide.match(/账号 .([a-z]+). \/ .(\d+).;/)
await page.fill('input[placeholder="请输入登录账号"]',u)
await page.fill('input[placeholder="请输入登录密码"]',p)
await click('form button')
await page.waitForFunction(()=>!location.hash.includes('login')||document.querySelector('.el-message--error'),undefined,{timeout:8000})
console.log(await page.evaluate(()=>[location.hash,document.querySelector('.el-message--error')?.innerText]))
