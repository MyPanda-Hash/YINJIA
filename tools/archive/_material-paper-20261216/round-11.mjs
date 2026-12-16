const task=await useTaskSpace('selfmade-delete-20261216-1315')
const page=task.page('p1')
async function shot(name){const {windowId}=await page.cdp('Browser.getWindowForTarget',{});await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}});await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-material-paper-20261216-1450/'+name+'.png'})}
for(const width of [1280,1920]){
 await page.cdp('Emulation.setDeviceMetricsOverride',{mobile:false,width:width*0.8,height:465,deviceScaleFactor:1.25})
 console.log(await page.evaluate(async()=>{await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return [innerWidth,document.querySelector('.sme-page').scrollWidth,[...document.querySelectorAll('.sme-table th')].map(e=>e.offsetWidth)]}))
 await shot('form-'+width)
}
await page.cdp('Emulation.clearDeviceMetricsOverride',{})
