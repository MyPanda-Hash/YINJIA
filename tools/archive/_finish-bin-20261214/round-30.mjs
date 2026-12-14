const task=await useTaskSpace("成品仓位验证1214")
const page=task.page("p1")
const shot=async(name)=>{
 const w=await page.cdp('Browser.getWindowForTarget',{})
 if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
 await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})
}
const show=async()=>console.log((await page.snapshot()).slice(-1150))
const goto=async code=>page.goto('http://127.0.0.1:8107/#/panelx/list/'+code)
await page.click('text="English (en)"')
await page.waitForFunction(()=>document.querySelector('.fg-bin h2')?.innerText.includes('Scan'),undefined,{timeout:5500}).catch(()=>{})
console.log(await page.evaluate(()=>[document.querySelector('.fg-bin')?.innerText,document.querySelector('.fg-bin input')?.placeholder,document.body.innerText.slice(0,130)]))
await shot('en')
