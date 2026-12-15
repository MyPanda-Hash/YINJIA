const task = await useTaskSpace('yinjia-workshop-20261216')
const page=task.page('p1')
const {fileURLToPath}=await import('node:url')
async function shot(name) {
 const w=await page.cdp('Browser.getWindowForTarget',{})
 if(w?.windowId) await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
 await page.screenshot({path:fileURLToPath(new URL('./'+name+'.png',import.meta.url))})
}
await page.click('.scheduled-bom .el-table__expand-icon >> nth=1')
await page.waitForSelector('.scheduled-bom .el-table__expanded-cell')
console.log(await page.evaluate(()=>document.querySelector('.el-table__expanded-cell').innerText.slice(0,230)))
await shot('scheduled')
const pending=page.waitForEvent('download',{timeout:12000})
await page.click('loc=role:button[name="导出全部分组 Excel"]')
const file=await pending
console.log(file.suggestedFilename())
await file.saveAs(fileURLToPath(new URL('./bom.xlsx',import.meta.url)))
