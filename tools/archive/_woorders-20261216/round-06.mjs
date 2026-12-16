const task = await useTaskSpace("wo-orders-20261216")
const page = task.page("p1")
console.log((await page.snapshot()).split('\n').filter(l=>l.includes('GD-2026-12-0007')).slice(0,1))
for(const no of ['GD-2026-12-0007','GD-2026-12-0005']){
await page.click('text="'+no+'"')
await page.waitForFunction(n=>document.querySelector('.bom-preview header')?.innerText.includes(n)&&document.querySelector('.bom-preview .paper')?.innerText.trim().length>0,no,{timeout:4000}).catch(()=>{})
console.log(await page.evaluate(()=>document.querySelector('.bom-preview')?.innerText.slice(0,230)))}
console.log(await page.evaluate(()=>document.querySelector('.wbs-row input')?.placeholder))
const {windowId}=await page.cdp('Browser.getWindowForTarget')
await page.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}})
await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-woorders-202612161032/orders.png'})


