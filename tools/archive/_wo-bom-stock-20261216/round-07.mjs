const task = await useTaskSpace('wo-bom-tree-1216')
const page = task.page('p1')
await page.click('text="GD-2026-12-0007"')
await page.waitForFunction(()=>document.querySelectorAll('.order-bom-details .stock').length>0 && [...document.querySelectorAll('.order-bom-details .stock')].every(n=>n.innerText.trim()!=='…'),undefined,{timeout:6500})
console.log(await page.evaluate(()=>({
rows:[...document.querySelectorAll('.order-bom-details .materials tr.el-table__row')].map(r=>[r.cells[0].innerText,r.querySelector('.stock')?.innerText]),
issues:[...document.querySelectorAll('.order-bom-details .issue')].map(n=>n.innerText),
cols:[...document.querySelectorAll('.materials thead')].map(el=>el.innerText.replace(/\s+/g,' ')),
sizes:[...document.querySelectorAll('.wbs-table .el-scrollbar__wrap')].map(el=>[el.scrollWidth,el.clientWidth]),
requests: performance.getEntriesByType('resource').filter(e=>e.name.includes('/scheduled/stock')).length
})))
const actual=await page.evaluate(()=>[...document.querySelectorAll('.order-bom-details .stock')].map(el=>el.innerText))
const expected=['0 支（成型前）','15000 PCS','15000 PCS','2500 个','0 套','525 kg','1900 kg','9225 kg','37215 kg']
if(JSON.stringify(actual)!==JSON.stringify(expected)) throw new Error('请重新核对测试账套当前结存')
await (async (name) => {
const {windowId} = await page.cdp('Browser.getWindowForTarget')
await page.cdp('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } })
await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-bom-stock-20261216-1456/'+name+'.png'})
})('stock-8090')
