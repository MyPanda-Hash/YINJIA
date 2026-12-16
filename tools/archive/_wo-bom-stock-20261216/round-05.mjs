const task = await useTaskSpace('wo-bom-tree-1216')
const page = task.page('p1')
await page.fill('input[placeholder="工单号、批次或产品"]','GD-2026-12-0007')
await page.click('text="按完整工单号查询"')
await page.waitForFunction(()=>document.querySelectorAll('.order-bom-details .stock').length>0 && [...document.querySelectorAll('.order-bom-details .stock')].every(n=>n.innerText.trim()!=='…'),undefined,{timeout:6500})
console.log(await page.evaluate(()=>({
rows:[...document.querySelectorAll('.order-bom-details .materials tr.el-table__row')].map(r=>[r.cells[0].innerText,r.querySelector('.stock')?.innerText]),
issues:[...document.querySelectorAll('.order-bom-details .issue')].map(n=>n.innerText),
cols:[...document.querySelectorAll('.materials thead')].map(el=>el.innerText.replace(/\s+/g,' ')),
sizes:[...document.querySelectorAll('.wbs-table .el-scrollbar__wrap')].map(el=>[el.scrollWidth,el.clientWidth]),
requests: performance.getEntriesByType('resource').filter(e=>e.name.includes('/scheduled/stock')).length
})))
await page.click('loc=role:button[name="切换语言"]')
await page.waitForSelector('text="English (en)"')
console.log((await page.snapshot()).split('\n').filter(l=>/English \(en\)|日本語|简体中文/.test(l)).slice(0,5))
