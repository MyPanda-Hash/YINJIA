// 真鼠标点「打印材料码」:两张送货单一次出纸
const task = await taskSpace('supplier-delivery-batch-20261215')
const page = await task.page('p1')
await page.click('.sdn-printbar .el-button--primary', { label: '打印材料码' })
await new Promise((r) => setTimeout(r, 12000))
