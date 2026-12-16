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
await page.reload()
await page.waitForFunction(()=>document.querySelector('.el-table__body')?.innerText.includes("M2-D胶粉"))
await read()
await shot('rule-zh')
await page.click('loc=role:button[name="切换语言"]')
await page.waitForFunction(()=>document.body.innerText.includes('English'))
console.log((await page.snapshot()).split('\n').filter(s=>/日本|English|英语/.test(s)))
