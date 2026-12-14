const task=await useTaskSpace("成品仓位验证1214")
const page=task.page("p1")
const shot=async(name)=>{
 const w=await page.cdp('Browser.getWindowForTarget',{})
 if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
 await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})
}
const show=async()=>console.log((await page.snapshot()).slice(-1150))
const goto=async code=>page.goto('http://127.0.0.1:8107/#/panelx/list/'+code)
if(!await page.evaluate(()=>document.body.innerText.includes('测试库') && document.querySelector('.el-message-box input').value==='FB-77C2FBE395224E33933302743A801D87'))throw Error()
await page.click('loc=role:button[name="确定"]')
await page.waitForFunction(()=>document.body.innerText.includes('撤销分仓')||!!document.querySelector('.el-message'))
console.log(await page.evaluate(()=>[document.body.innerText.slice(200,445),document.querySelector('.el-message')?.innerText]))
