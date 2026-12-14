const task = await useTaskSpace('pick-main-material-20261104')
const page = task.page('p1')
const result=await page.evaluate(async()=>{
  const files=[...new Set(performance.getEntriesByType('resource').map(r=>r.name).filter(u=>u.startsWith(location.origin+'/assets/')&&u.endsWith('.js')&&/\/(PanelxList|index)-/.test(u)))]
  return Promise.all(files.map(async u=>{const t=await (await fetch(u)).text();return [u.split('/').at(-1),t.includes('改号已保存，未能重新打开单据，请按新编号查询'),t.includes('已有审批记录的单据编号不能更改或复用')]}))
})
console.log(result.filter(v=>v[1]||v[2]||v[0].includes('CF1Al8Pn')))
