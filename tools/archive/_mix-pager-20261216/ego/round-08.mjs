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
console.log(entry.state)
console.log((await page.snapshot()).split('\n').filter(x=>x.includes('测试库')||x.includes('YINJIA-MES')||x.includes('combobox')))
await page.click('text="YINJIA-MES"')
await page.waitForFunction(()=>document.body.innerText.includes('测试库'))
console.log((await page.snapshot()).split('\n').filter(s=>s.includes('测试库')))
