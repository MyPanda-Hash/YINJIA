const NAME = "mix-substitution-20261216-01"
const entry = (await listTaskSpaces()).find(s=>s.name===NAME)
const task = !entry ? await createTaskSpace(NAME)
  : entry.ownership === "user" ? await claimTaskSpace(NAME)
  : entry.ownership === "agentDelegatedToUser" ? await takeOverTaskSpace(NAME)
  : await useTaskSpace(NAME)
const page = task.page('p1')
const root = decodeURIComponent(new URL('.',import.meta.url).pathname).replace(/^\/(?=[A-Z]:)/i,'')
const shot = async filename => {
  const {windowId} = await page.cdp('Browser.getWindowForTarget', {})
  await task.cdp('Browser.setWindowBounds', {windowId,bounds:{windowState:'normal'}})
  await page.screenshot({path:root+filename+'.png'})
}
await page.click('button[aria-label="下一页"]')
await page.waitForFunction(()=>document.querySelectorAll('.el-table__body tr:not(.ph-row)').length===10)
console.log(await page.evaluate(()=>[document.querySelector('.arch-pager .el-pagination__jump input').value,document.querySelector('.arch-pager button.btn-next').disabled]))
await page.goto('http://127.0.0.1:5191/?mobile=0#/panelx/list/MIX_SUBSTITUTE')
await page.waitForFunction(()=>document.body.innerText.includes('登录工厂')||document.body.innerText.includes('原物料编号'))
console.log((await page.snapshot()).slice(-1030))
