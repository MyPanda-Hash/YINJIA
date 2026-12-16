const task=await useTaskSpace('selfmade-delete-20261216-1315')
const page=task.page('p1')
async function shot(name){const {windowId}=await page.cdp('Browser.getWindowForTarget',{});await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}});await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-material-paper-20261216-1450/'+name+'.png'})}
await page.fill('input[placeholder="如 BK1-D/10"]','BK1-D/10')
await page.fill('input[placeholder="如 261025"]','261216')
for(const width of [1280,1920]){
 await page.cdp('Emulation.setDeviceMetricsOverride',{mobile:false,width,height:700,deviceScaleFactor:1})
 await page.waitForFunction(w=>innerWidth===w,width)
 console.log(await page.evaluate(()=>[innerWidth,document.querySelector('.sme-page').scrollWidth,[...document.querySelectorAll('.sme-table th')].map(e=>e.offsetWidth)]))
 await shot('entry-'+width)
}
await page.cdp('Emulation.clearDeviceMetricsOverride',{})
