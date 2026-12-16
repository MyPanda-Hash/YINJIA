const task = await useTaskSpace("mix-substitution-20261216-01")
const page = task.page('p1')
const root = decodeURIComponent(new URL('.',import.meta.url).pathname).replace(/^\/(?=[A-Z]:)/i,'')
const shot = async filename => {
  const {windowId} = await page.cdp('Browser.getWindowForTarget', {})
  await task.cdp('Browser.setWindowBounds', {windowId,bounds:{windowState:'normal'}})
  await page.screenshot({path:root+filename+'.png'})
}
await page.cdp('Emulation.setDeviceMetricsOverride',{width:412,height:915,deviceScaleFactor:1,mobile:true})
const openScreen=async(path,product)=>{
 await page.goto('http://127.0.0.1:8191/?mobile=1#/panelx/list/'+path)
 await page.waitForFunction(p=>document.body.innerText.includes(p)&&document.body.innerText.includes('YJ-ZX-003'),product,{timeout:6000})
 console.log(await page.evaluate(()=>[location.hash,innerWidth,document.body.scrollWidth,document.querySelectorAll('.sub-option').length,document.querySelector('.sub-option')?.innerText]))
 console.log((await page.snapshot({scope:'full_page'})).split('\n').filter(x=>x.includes('输入物料编码')))
}
const scan=async allowed=>{
 const mat='input[placeholder="扫物料码或输入物料编码"]'
 await page.fill(mat,'YJ-ZX-001|T1216')
 await page.press(mat,'Enter')
 await page.waitForFunction(ok=>ok?!!document.querySelector('.sub-used'):document.body.innerText.includes('不允许'),allowed,{timeout:6000})
 await page.evaluate(()=>{const el=document.querySelector('.sub-used')||document.querySelector('input[placeholder="扫物料码或输入物料编码"]');el.scrollIntoView({block:'center'})})
 console.log(await page.evaluate(()=>document.body.innerText.split('\n').filter(x=>x.includes('替代')||x.includes('T1216')||x.includes('不允许'))))
}
await openScreen('MOBILE_PICK/doc?id=42','GD-2026-11-0036')
await scan(false)
await openScreen('MOBILE_MIX_SCAN/doc?wo=GD-2026-11-0036&line=1','GD-2026-11-0036')
await scan(false)
await page.goto('http://127.0.0.1:8191/?mobile=0#/panelx/list/MIX_SUBSTITUTE')
await page.waitForFunction(()=>document.body.innerText.includes("原物料编号"))
console.log(await page.evaluate(()=>[document.querySelectorAll('.el-table__body tr:not(.ph-row)').length, document.body.innerText.includes('测试库')]))
