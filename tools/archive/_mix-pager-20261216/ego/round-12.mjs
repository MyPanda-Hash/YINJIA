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
const read = async()=>console.log(await page.evaluate(()=>{
 const bar = document.querySelector('.arch-pager'), records=[...document.querySelectorAll('.el-table__body tr:not(.ph-row)')]
 const bounds = el => { if(!el) return []; const r=el.getBoundingClientRect();return [r.left,r.top,r.width,r.height].map(Math.round)}
 return { n:document.querySelectorAll('.arch-pager').length,tip: bar?.innerText, prev:bar?.querySelector('button.btn-prev')?.disabled, next:bar?.querySelector('button.btn-next')?.disabled, current:bar?.querySelector('.el-pagination__jump input')?.value,
 first:records[0]?.cells[0]?.innerText,last:records.at(-1)?.cells[0]?.innerText,count:records.length,bar:bounds(bar), pager:bounds(bar?.querySelector('.el-pagination')), width:innerWidth,scroll:document.querySelector('.panelx-list .body')?.scrollHeight-document.querySelector('.panelx-list .body')?.clientHeight}
}))
const rows = async n => page.waitForFunction(count=>document.querySelectorAll('.el-table__body tr:not(.ph-row)').length===count,n,{timeout:4200})
const add=async n=>{if(!await page.evaluate(()=>document.body.innerText.includes('YINJIA-MES·测试库')&&location.hash.endsWith('MIX_SUBSTITUTE')))throw Error('测试账套或面板不符')
for(let i=0;i<n;i++)await page.click('loc=role:button[name="新增数据"]')}
await page.click('text="10条/页"')
await page.waitForFunction(()=>document.querySelector('.arch-pager')?.innerText.includes("10条/页"))
await add(10)
await read()
console.log(await page.evaluate(()=>[...document.querySelector('.el-table__body tr:not(.ph-row)').cells].map(td=>td.querySelector('input')?.outerHTML.substring(0,105)||td.innerText.trim())))
console.log((await page.snapshot()).split('\n').filter(x=>/上一页|下一页|前往|spinbutton|输入页码|textbox/.test(x)).slice(0,10))
