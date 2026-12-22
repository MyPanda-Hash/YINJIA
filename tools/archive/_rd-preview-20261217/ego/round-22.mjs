import { capture } from './common.mjs'
const task = await useTaskSpace('pick-main-material-20261104-rd-query-1217-1309')
const page = task.page('p1')
console.log((await page.snapshot()).split('\n').filter(s=>s.includes('December')||s.includes('"17"')).slice(-8))
await capture(task,page,'verified-calendar',515)
const cell=await page.evaluate(()=>{
  const t=[...document.querySelectorAll('.el-date-range-picker__content.is-left td.available')].find(e=>e.offsetWidth&&e.innerText.trim()==='17')
  const h=t.closest('.el-date-range-picker__content').querySelector('.el-date-range-picker__header').innerText
  if(!h.includes('2026')||!h.includes('December')) throw Error('需选择 2026 年 12 月')
  const r=t.getBoundingClientRect()
  if(!t.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))throw Error('日期被遮挡')
  return [r.x+r.width/2,r.y+r.height/2]
})
for (const side of ['开始','结束']) await page.mouse.click(...cell,{label:'选择'+side+'日期 12 月 17 日'})
await page.waitForFunction(()=>document.querySelectorAll('.apv-table tbody tr').length===1,undefined,{timeout:3000})
const values=await page.evaluate(()=>({range:[...document.querySelectorAll('.apv-date-range input')].map(e=>e.value),row:document.querySelector('.apv-table tbody tr').innerText}))
console.log(values)
if(values.range.join(',')!=='2026-12-17,2026-12-17'||!values.row.includes('C3项目'))throw Error('日期筛选未按申请日匹配')
console.log((await page.snapshot()).split('dialog "立项查询"').pop().split('\n').filter(s=>s.includes('跳转')||s.includes('重置')||s.includes('审批中')))
