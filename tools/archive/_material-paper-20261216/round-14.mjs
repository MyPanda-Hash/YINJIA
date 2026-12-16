const task=await useTaskSpace('selfmade-delete-20261216-1315')
const page=task.page('p1')
async function shot(name){const {windowId}=await page.cdp('Browser.getWindowForTarget',{});await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}});await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-material-paper-20261216-1450/'+name+'.png'})}
console.log((await page.snapshot()).split('材料二维码标签').pop().slice(0,590))
console.log(await page.evaluate(()=>[...document.querySelectorAll('.qr-label-dlg .label-paper input')].map(e=>[e.value,e.checked])))
