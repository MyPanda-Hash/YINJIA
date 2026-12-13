const task=await useTaskSpace('YINJIA 本机服务验证 1213')
const page=task.page('p1')
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})}
console.log(await page.evaluate(()=>[...document.querySelectorAll('input')].map(x=>[x.placeholder,x.value.length,x.type])))
console.log((await page.snapshot()).split('\n').filter(l=>/combobox|YINJIA-MES|工厂|进入系统/.test(l)).slice(0,13))
