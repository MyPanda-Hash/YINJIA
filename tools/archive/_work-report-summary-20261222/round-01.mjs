const task = await createTaskSpace('报工汇总-20261222')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/WO_REPORT_LIST')
await page.waitForFunction(()=>document.querySelector('.report-count') && document.querySelector('tbody tr'),undefined,{timeout:45000})
const snap = await page.snapshot()
console.log(snap.split('\n').filter(line=>line.includes('报工汇总')||line.includes('1207')))
if (snap.includes('报工汇总')) {
 await page.click('loc=role:button[name="报工汇总"]')
 await page.waitForFunction(()=>document.querySelector('.work-summary tbody,.work-summary [role=alert]'))
 console.log(await page.evaluate(()=>document.querySelector('.work-summary').innerText.slice(0,460)))
}
const w=await page.cdp('Browser.getWindowForTarget',{})
await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
await page.screenshot({path:new URL('./summary.png',import.meta.url).pathname.slice(1)})
