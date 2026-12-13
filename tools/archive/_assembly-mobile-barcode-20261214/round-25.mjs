const task=await useTaskSpace('YINJIA 手机组装与成品标签 1214')
const page=task.page('p1')
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})}
console.log(await page.evaluate(()=>({scope:location.origin,path:location.hash,vue:performance.getEntriesByType('resource').map(x=>x.name).filter(x=>/\/(vue.js|QrLabelDialog.vue|barcodeLabel.js)($|\?v=)/.test(x)).slice(0,4),button:[...document.querySelectorAll('.act-name')].find(n=>n.textContent.trim()==='打印标签')?.closest('.tb-item,button,.el-button,.tb-group')?.className})))
console.log((await page.snapshot()).split('\n').filter(x=>x.includes('系统管理员')).slice(0,4))
