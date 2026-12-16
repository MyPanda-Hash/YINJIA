const task = await createTaskSpace('sample-wrap-20261217')
const page = task.page('p1')

await page.goto('http://localhost:5173/#/panelx/list/RD_SAMPLE_EXT', { timeout: 30000 })
await page.waitForFunction(() => document.querySelector('.as-panel-RD_SAMPLE_EXT, input[type=password], .px-list, .el-empty') || document.body.innerText.includes('查询单据'), undefined, { timeout: 10000 }).catch(() => {})
console.log((await page.snapshot()).slice(-2000))
