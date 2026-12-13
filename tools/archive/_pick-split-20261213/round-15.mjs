const task=await useTaskSpace('YINJIA 领料发料分岗 20261213')
const page=task.page('p1')
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})}
await shot("approved")
for (const [lang,txt] of [['en','Net received'],['ja','正味受取数']]) {await page.selectOption('select',lang);await page.waitForFunction(x=>document.body.innerText.includes(x),txt,{timeout:3500});console.log(await page.evaluate(()=>document.querySelector('.mp-sh-row').innerText))}
await page.selectOption('select','zh-CN')
