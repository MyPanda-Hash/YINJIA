const task = await useTaskSpace('wo-bom-tree-1216')
const page = task.page('p1')
const pending = page.waitForEvent('download', {timeout: 10000})
await page.click('text="导出所选工单 Excel (2)"')
const file = await pending
await file.saveAs('D:/workspace/yinjia/_scratch/ego-wo-only-20261216-1141/orders.xlsx')
console.log(file.suggestedFilename())
console.log((await page.snapshot()).split('\n').filter(l=>l.includes('"中"') || l.includes('语言')).slice(0,4))
