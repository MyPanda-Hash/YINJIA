const task=await useTaskSpace('selfmade-delete-20261216-1315')
const page=task.page('p1')
async function shot(name){const {windowId}=await page.cdp('Browser.getWindowForTarget',{});await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}});await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-material-paper-20261216-1450/'+name+'.png'})}
await page.click('text=75 × 100 mm')
await page.waitForFunction(()=>document.querySelector('.label-paper input:checked')?.value==='75x100')
await shot('product-paper')
await page.click('loc=role:button[name="打印"]')
await page.waitForFunction(()=>window.chosen==='75x100')
console.log(await page.evaluate(()=>[window.chosen,document.querySelector('.sme-table colgroup').outerHTML]))
