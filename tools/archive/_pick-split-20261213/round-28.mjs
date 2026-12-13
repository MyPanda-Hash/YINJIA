const task=await useTaskSpace('YINJIA 本机服务验证 1213')
const page=task.page('p1')
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})}
console.log(await page.evaluate(()=>Array.from(document.querySelectorAll('.mp-wo-row'),x=>[x.innerText.split('\n').slice(0,2),[...x.querySelectorAll('button')].map(b=>b.textContent.trim())])))
console.log((await page.snapshot()).split('\n').filter(l=>/0017|#2|请领|button/.test(l)).slice(-20))
