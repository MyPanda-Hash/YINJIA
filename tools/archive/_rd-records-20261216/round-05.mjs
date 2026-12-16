const task = await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page=task.page('p3')
const shot=async(name)=>{const w=await page.cdp('Browser.getWindowForTarget',{});await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-rd-records-20261216-2135/'+name+'.png'})}
const titles=()=>page.evaluate(()=>[...document.querySelectorAll('.rs-grp th')].map(x=>x.textContent.trim()))
console.log(await titles())
await page.reload()
await page.waitForSelector('.record-basics')
console.log('重新打开',await titles())
const state=await page.snapshot({scope:'full_page'})
if(!state.includes('YINJIA-MES·测试库')) throw new Error('需要测试账套')
await page.click('text="字段编辑"')
await page.waitForSelector('.record-groups')
const target='input[placeholder="出水含量（ug/L）"]'
console.log((await page.snapshot()).split('dialog').pop().slice(0,680))
if(await page.evaluate(s=>document.querySelector(s).value,target)==='出水读数（ug/L）'){
 await shot('restored-from-config')
 await page.fill(target,'')
 await page.click('loc=role:button[name="保存"]')
 await page.waitForFunction(()=>[...document.querySelectorAll('.rs-grp th')].some(x=>x.textContent.trim()==='出水含量（ug/L）'))
 console.log('已还原',await titles())
}
