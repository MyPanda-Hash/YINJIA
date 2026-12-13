const task=await useTaskSpace('YINJIA 领料发料分岗 20261213')
const page=task.page('p1')
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})}
await page.click('@52');await page.waitForFunction(()=>window.mockPick.docs[0].轮次.length===1)
console.log(await page.evaluate(()=>[window.mockPick.sheet().行,document.body.innerText.slice(-190)]))
console.log((await page.snapshot()).split('\n').filter(l=>/button|textbox|已发|待发|[46]00|1200/.test(l)).join('\n'))
