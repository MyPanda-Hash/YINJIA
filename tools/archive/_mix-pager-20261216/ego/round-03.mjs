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
await page.goto('http://localhost:5173/?mobile=0#/panelx/list/MIX_SUBSTITUTE')
await page.waitForFunction(()=>document.body.innerText.includes('原物料编号')||document.body.innerText.includes('登录工厂'))
console.log(await page.evaluate(()=>[document.body.innerText.slice(0,165),document.querySelectorAll('.arch-pager').length,document.querySelectorAll('.el-table__body tr:not(.ph-row)').length]))
console.log((await page.snapshot()).split("\n").filter(r=>/进入系统|新增数据|登录工厂|测试库/.test(r)).slice(0,10))
console.log((await page.snapshot()).slice(0,650))
