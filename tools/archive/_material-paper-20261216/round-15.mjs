const task=await useTaskSpace('selfmade-delete-20261216-1315')
const page=task.page('p1')
async function shot(name){const {windowId}=await page.cdp('Browser.getWindowForTarget',{});await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}});await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-material-paper-20261216-1450/'+name+'.png'})}
const fs=await import('node:fs/promises')
for(const paper of ['100x75','75x100']){
 await page.click('text='+paper.replace('x',' × ')+' mm')
 await page.evaluate(()=>{window.printed=false;window.print=()=>window.printed=true})
 await shot('barcode-'+paper)
 await page.click('loc=role:button[name="打印"]')
 await page.waitForFunction(()=>window.printed)
 const pdf=await page.cdp('Page.printToPDF',{preferCSSPageSize:true,printBackground:true,displayHeaderFooter:false})
 await fs.writeFile(new URL('barcode-'+paper+'.pdf',import.meta.url),Buffer.from(pdf.data,'base64'))
 await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')))
}
await page.evaluate(()=>window.sample.unmount())
