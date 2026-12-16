const task=await useTaskSpace('selfmade-delete-20261216-1315')
const page=task.page('p1')
async function shot(name){const {windowId}=await page.cdp('Browser.getWindowForTarget',{});await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}});await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-material-paper-20261216-1450/'+name+'.png'})}
await page.waitForFunction(()=>document.querySelector('.sme-card'))
console.log(await page.evaluate(()=>[innerWidth,document.querySelector('.sme-table').offsetWidth,[...document.querySelectorAll('.sme-table th')].map(el=>el.offsetWidth)]))
await shot('entry-compact')
await page.evaluate(async()=>{const {chooseLabelPaper}=await import('/src/core/views/chooseLabelPaper.js'); chooseLabelPaper().then(p=>window.chosen=p)})
await page.waitForFunction(()=>document.querySelector('.el-message-box'))
console.log((await page.snapshot()).slice(-600))
