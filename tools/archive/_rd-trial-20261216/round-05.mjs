const task = await useTaskSpace('rd-trial-20261216')
const page = task.page('p1')
const target='YINJIA-MES'
if(await page.evaluate(()=>document.querySelector('.factory-switch-dialog .fs-name.target')?.textContent.trim())!==target) throw Error('账套不一致')
// 归档时省去凭据输入，重放时由操作人登录目标账套并交还页面。
await task.handOff()
