const task=await useTaskSpace('selfmade-delete-20261216-1315')
const page=task.page('p1')
async function shot(name){const {windowId}=await page.cdp('Browser.getWindowForTarget',{});await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}});await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-material-paper-20261216-1450/'+name+'.png'})}
const lines=(await page.snapshot()).split('\n')
console.log(lines.slice(lines.findIndex(l=>l.includes('二维码标签'))-2).slice(0,14))
console.log(lines.filter(l=>l.includes('checkbox')).slice(0,4))
console.log(await page.evaluate(()=>[...document.querySelectorAll('input[type=checkbox]')].slice(0,3).map(el=>el.parentElement.outerHTML.slice(0,160))))
