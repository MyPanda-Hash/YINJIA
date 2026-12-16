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
await page.goto('http://localhost:5173/?mobile=0#/panelx/list/PROD_MOLD')
await page.waitForFunction(()=>document.body.innerText.includes('生产模具表明细')&&document.querySelector('.arch-pager .el-pagination__total'),undefined,{timeout:6500}).catch(()=>{})
console.log(await page.evaluate(()=>[document.querySelector('.arch-pager')?.innerText,document.querySelectorAll('.el-table__body tr:not(.ph-row)').length,document.body.innerText.slice(158,330)]))
console.log((await page.snapshot()).split('\n').filter(r=>/下一页|上一页|Go to|前往|条\/页/.test(r)).slice(0,10))
