const task=await useTaskSpace("成品仓位验证1214")
const page=task.page("p1")
const shot=async(name)=>{
 const w=await page.cdp('Browser.getWindowForTarget',{})
 if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
 await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})
}
const show=async()=>console.log((await page.snapshot()).slice(-1150))
const goto=async code=>page.goto('http://127.0.0.1:8107/#/panelx/list/'+code)
for (const i of [0,1]) {
 await page.fill('.fg-part input[inputmode="decimal"] >> nth='+i,i?'2':'4')
 await page.click('.fg-part .el-select__wrapper >> nth='+i)
 await page.waitForFunction(()=>[...document.querySelectorAll('.el-select-dropdown__item')].some(x=>x.offsetWidth && x.textContent==='B1-02-1'))
 await page.evaluate(()=>[...document.querySelectorAll('.el-select-dropdown__item')].find(x=>x.offsetWidth && x.textContent==='B1-02-1').click())
 await page.waitForFunction(()=>![...document.querySelectorAll('.el-select-dropdown__item')].some(x=>x.offsetWidth))
}
await shot('move')
await page.click('loc=role:button[name="确认提交"]')
await page.waitForFunction(()=>!!document.querySelector('.el-message-box'))
console.log(await page.evaluate(()=>document.querySelector('.el-message-box').innerText))
