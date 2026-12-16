const task = await useTaskSpace('rd-trial-20261216')
const page = task.page('p1')
const original='YINJIA-MES·测试库'
if(!(await page.snapshot()).includes('button "YINJIA-MES"')) throw Error('当前账套不匹配')
await page.click('loc=role:button[name="YINJIA-MES"]')
await page.waitForSelector('loc=role:menuitem[name="YINJIA-MES·测试库"]')
if(!(await page.snapshot()).includes('menuitem[name="YINJIA-MES·测试库"]')) throw Error('找不到原账套')
await page.click('loc=role:menuitem[name="YINJIA-MES·测试库"]')
await page.waitForSelector('.factory-switch-dialog input[type="password"]')
console.log((await page.snapshot()).split('\n').slice(-22).filter(x=>x.includes('YINJIA')||x.includes('切换')))
const target=original
if(await page.evaluate(()=>document.querySelector('.factory-switch-dialog .fs-name.target')?.textContent.trim())!==target) throw Error('账套不一致')
// 归档时省去凭据输入，重放时由操作人登录目标账套并交还页面。
await task.handOff()
