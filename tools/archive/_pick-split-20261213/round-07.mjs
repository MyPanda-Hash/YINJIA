const task=await useTaskSpace('YINJIA 领料发料分岗 20261213')
const page=task.page('p1')
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})}
await page.fill('@40','A');await page.press('@40','Enter')
await page.waitForFunction(()=>document.body.innerText.includes('原料仓'))
console.log((await page.snapshot()).split('\n').filter(l=>/textbox|spinbutton|button|批次|仓|数量|本轮/.test(l)).join('\n'))
console.log(await page.evaluate(()=>[...document.querySelectorAll("input")].map(e=>[e.type,e.value,e.className])))
