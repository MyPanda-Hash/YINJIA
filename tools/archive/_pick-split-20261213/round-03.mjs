const task=await useTaskSpace('YINJIA 领料发料分岗 20261213')
const page=task.page('p1')
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})}
await page.click('@17');await page.waitForFunction(()=>document.body.innerText.includes('本次请领'));console.log((await page.snapshot()).split('\n').filter(l=> /总需求|待发|净已领|本次请领|文本|[0-9]{4}|spinbutton|textbox|提交请领|清空数量|密封圈|外壳/.test(l)).join('\n'));console.log(await page.evaluate(()=>Array.from(document.querySelectorAll('.mp-sh-row input'),e=>e.outerHTML.slice(0,260))))
