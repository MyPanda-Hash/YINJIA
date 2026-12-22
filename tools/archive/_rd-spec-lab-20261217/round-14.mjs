const task = await useTaskSpace('pick-main-material-20261104-rd-20261217-1410')
const page = task.page('p1')
import { shot } from './common.mjs'
await page.click('.tas-controls input[value="all"] + span')
console.log(await page.evaluate(()=>[document.querySelector('.tas-page').innerText.slice(-570),document.querySelector('.tas-page .el-table__body tr')?.outerHTML.slice(0,165)]))
console.log((await page.snapshot()).split('\n').filter(l=>/按测试项目|1500|SW-2026|配置明细|导出 Excel/.test(l)).slice(-10))
await shot(task,page,'water-all','.tas-page',414)
