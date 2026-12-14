const task=await useTaskSpace("成品仓位验证1214")
const page=task.page("p1")
const shot=async(name)=>{
 const w=await page.cdp('Browser.getWindowForTarget',{})
 if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
 await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})
}
const show=async()=>console.log((await page.snapshot()).slice(-1150))
const goto=async code=>page.goto('http://127.0.0.1:8107/#/panelx/list/'+code)
console.log((await page.snapshot()).split('\n').filter(s=>s.includes('B1-')).slice(0,5))
console.log(await page.evaluate(()=>[...document.querySelectorAll('.el-select-dropdown__item')].filter(e=>e.offsetWidth).slice(0,4).map(x=>x.textContent)))
