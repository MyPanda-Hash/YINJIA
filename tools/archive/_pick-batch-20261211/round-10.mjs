// round-10:生产领料列表(类型筛选/批次标)→ 打开刚生成的那张批次的单据页(批次号/提交按钮)
const task = await taskSpace(21)
const page = task.page('p1')
await page.goto('http://127.0.0.1:8091/#/panelx/list/MOBILE_PICK', { timeout: 60000 })
await page.waitForTimeout(2500)
const listState = await page.evaluate(() => ({
  筛选按钮: [...document.querySelectorAll('.mp-filter .el-radio-button')].map((n) => n.textContent.trim()),
  卡片: [...document.querySelectorAll('.mp-doc')].slice(0, 6).map((n) => n.textContent.replace(/\s+/g, ' ').trim()),
}))
console.log(JSON.stringify(listState, null, 1))
const shot1 = await page.screenshot({ path: 'C:/workspace-shots/pick-batch-list.png' })
// 点第一张(最新)进单据页
await page.evaluate(() => { document.querySelector('.mp-doc')?.click() })
await page.waitForTimeout(2500)
const docState = await page.evaluate(() => ({
  url: location.hash,
  抬头: [...document.querySelectorAll('.mp-kv')].map((n) => n.textContent.replace(/\s+/g, ' ').trim()),
  底部按钮: [...document.querySelectorAll('.mp-foot button')].map((b) => b.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean),
}))
console.log(JSON.stringify(docState, null, 1))
const shot2 = await page.screenshot({ path: 'C:/workspace-shots/pick-batch-doc.png' })
console.log({ shot1, shot2 })
