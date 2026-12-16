const task = await useTaskSpace("mix-substitution-20261216-01")
const page = task.page('p1')
const root = decodeURIComponent(new URL('.',import.meta.url).pathname).replace(/^\/(?=[A-Z]:)/i,'')
const shot = async filename => {
  const {windowId} = await page.cdp('Browser.getWindowForTarget', {})
  await task.cdp('Browser.setWindowBounds', {windowId,bounds:{windowState:'normal'}})
  await page.screenshot({path:root+filename+'.png'})
}
const input='input[placeholder="输入关键字过滤…"]'
const choose=async code=>{
  await page.fill(input,code)
  await page.press(input,'Enter')
  await page.waitForFunction(c=>[...document.querySelectorAll('.rpd-table td:nth-child(2)')].some(el=>el.innerText.trim()===c),code)
  const state=await page.snapshot()
  if(!state.includes(code))throw Error(code)
  await page.click('css=.rpd-table td:nth-child(2) .cell:text-is("'+code+'")')
}
const accept=async n=>{
  await page.click('loc=role:button[name="确定导入（'+n+' 行）"]')
  await page.waitForSelector(input,{state:'hidden'})
}
const col=async n=>{
  await page.click('.el-table__body tr:not(.ph-row) td:nth-child('+n+') input')
  await page.waitForSelector(input)
}
const read=async()=>console.log(await page.evaluate(()=>[...document.querySelectorAll('.el-table__body tr:not(.ph-row)')][0]&&[...document.querySelector('.el-table__body tr:not(.ph-row)').cells].map(td=>td.querySelector('input')?.value||td.innerText.trim())))
await col(4)
await choose('YJ-ZX-001')
await accept(1)
await col(6)
await choose('T042')
await choose('A-54-08')
await shot('product-selection')
await accept(2)
await col(7)
await choose('A-54-08')
await accept(1)
await read()
console.log(await page.evaluate(()=>document.querySelector('.el-table__body tr:not(.ph-row) td:nth-child(9)').outerHTML.slice(-500)))
