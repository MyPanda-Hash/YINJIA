import { capture } from './common.mjs'
const task = await useTaskSpace('pick-main-material-20261104-rd-query-1217-1309')
const page = task.page('p1')
for(const lang of ['en','ja','zh-CN']){
  const info=await page.evaluate(async locale=>{
    const {i18n,ensureLocalePack}=await import(performance.getEntriesByType('resource').find(e=>e.name.includes('/src/i18n/index.js')).name)
    await ensureLocalePack(locale)
    i18n.global.locale.value=locale
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))
    const scope=document.querySelector('.apv-panel')
    return [scope.querySelector('.apv-title').innerText,scope.querySelector('.apv-search input').placeholder,scope.querySelector('.apv-date-range span').innerText,[...scope.querySelectorAll('thead th')].map(e=>e.innerText)]
  },lang)
  console.log(lang,info)
  if(lang==='en'&&/[\u4e00-\u9fa5]/.test(JSON.stringify(info)))throw Error('英文新增字段未翻译')
  if(lang==='ja'&&(!info[1].includes('プロジェクト名')||!info[3].includes('立項番号'))) throw Error('日文新增字段未翻译')
  await capture(task,page,'verified-'+lang)
}
const search='.apv-search input'
for(const keyword of ['C3项目','LXA-2026-12-0005','C-952026121701']){
  await page.fill(search,keyword)
  await page.waitForFunction(kw=>document.querySelector('.apv-search input')?.value===kw && document.querySelectorAll('.apv-table tbody tr').length===1,keyword,{timeout:4000})
  const result=await page.evaluate(()=>document.querySelector('.apv-table tbody tr').innerText)
  console.log(keyword,result)
  if(!result.includes('LXA-2026-12-0005')) throw Error('检索错单')
}
await page.fill(search,'')
await page.waitForFunction(()=>document.querySelectorAll('.apv-table tbody tr').length===3)

await page.click('.apv-date-range input[placeholder="开始日期"]')
await page.waitForFunction(()=>[...document.querySelectorAll('.el-date-range-picker .el-date-table')].some(t=>t.offsetWidth>0))
console.log((await page.snapshot()).split('\n').filter(s=>s.includes('December')||s.includes('"17"')).slice(-8))
