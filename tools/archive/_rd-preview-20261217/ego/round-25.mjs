import { choose } from './common.mjs'
const task = await useTaskSpace('pick-main-material-20261104-rd-query-1217-1309')
const page = task.page('p1')
await choose(page,'二级','C2项目')
await page.click('.apv-back')
await page.waitForSelector('.apv-panel',{state:'hidden'})
console.log((await page.snapshot()).split('\n').filter(s=>s.includes('YINJIA-MES·测试库')).slice(0,1))
