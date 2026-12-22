import { choose } from './common.mjs'
const task = await useTaskSpace('pick-main-material-20261104-rd-query-1217-1309')
const page = task.page('p1')
await choose(page,'审批中','C3项目')
await page.click('.apv-bar .apv-sel >> nth=1')
console.log((await page.snapshot()).split('\n').filter(s=>s.includes('二级')).slice(-4))
console.log(await page.evaluate(()=>[...document.querySelectorAll('.el-select-dropdown__item')].filter(e=>e.offsetWidth).map(e=>[e.innerText,e.closest('.el-popper').style.zIndex])))
