const task = await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page=task.page('p3')
const shot=async(name)=>{const w=await page.cdp('Browser.getWindowForTarget',{});await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-rd-records-20261216-2135/'+name+'.png'})}
const target='input[placeholder="出水含量（ug/L）"]'
const save='loc=role:button[name="保存"]'
const state=await page.snapshot()
if(!state.includes('YINJIA-MES·测试库') || !state.includes('父表头')) throw new Error('需要测试账套')
console.log(state.slice(-560))
const cur=await page.evaluate(s=>document.querySelector(s).value,target)
if(cur!=='') throw new Error('已有自定义标题，跳过')
await page.fill(target,'出水读数（ug/L）')
await page.click(save)
await page.waitForFunction(()=>document.querySelector('.el-message')||[...document.querySelectorAll('th')].some(x=>x.textContent.includes('出水读数')))
console.log(await page.evaluate(()=>[...document.querySelectorAll('.el-message,.rs-grp th')].map(x=>x.textContent.trim())))
console.log((await page.snapshot()).slice(-460))
