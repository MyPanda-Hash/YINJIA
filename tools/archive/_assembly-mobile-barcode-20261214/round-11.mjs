const task=await useTaskSpace('YINJIA 手机组装与成品标签 1214')
const page=task.page('p1')
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})}
await page.cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true})
await page.cdp('Emulation.setUserAgentOverride',{userAgent:'Mozilla/5.0 (Linux; Android 13; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'})
const snap=await page.snapshot({scope:'full_page'})
if(!(await page.url()).startsWith('http://localhost:5173/')||!snap.includes('YINJIA-MES·测试库'))throw new Error('仅核对本机测试库')
for(const amount of [1,10]) {
 await page.fill('.mp-qty input',String(amount))
 await page.press('.mp-qty input','Tab')
 console.log(await page.evaluate(()=>({qty:document.querySelector('.mp-qty input').value,rows:[...document.querySelectorAll('.mp-bom tbody tr')].map(r=>[...r.cells].slice(-2).map(x=>[x.innerText,x.scrollWidth<=x.clientWidth]))})))
}
const hide=await page.evaluate(()=>{const css=document.createElement('style');css.id='qa-privacy';css.textContent='.mp-wo,.mp-bom-doc,.mp-bom-tbl tbody td:nth-child(-n+2),.mp-right .mp-rec, .mp-top .mp-base,.mp-left input:not([role=spinbutton]) {visibility:hidden!important}';document.head.append(css);document.querySelector('.mp-bom').scrollIntoView({block:'center'});return document.querySelectorAll('.mp-bom-tbl tbody td:nth-child(-n+2)').length})
await shot('report-phone')
await page.evaluate(()=>document.querySelector('#qa-privacy')?.remove())
