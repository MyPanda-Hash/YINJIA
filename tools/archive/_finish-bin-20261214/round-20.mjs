const task=await useTaskSpace("成品仓位验证1214")
const page=task.page("p1")
const shot=async(name)=>{
 const w=await page.cdp('Browser.getWindowForTarget',{})
 if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
 await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})
}
const show=async()=>console.log((await page.snapshot()).slice(-1150))
const goto=async code=>page.goto('http://127.0.0.1:8107/#/panelx/list/'+code)
await page.click('button[aria-label="关闭此对话框"]')
await goto('FINISH_BIN')
await page.waitForFunction(()=>document.body.innerText.includes('FB-34014')||document.querySelector('.el-message--error'),undefined,{timeout:4500}).catch(()=>{})
console.log(await page.evaluate(()=>document.body.innerText.slice(-650)))
