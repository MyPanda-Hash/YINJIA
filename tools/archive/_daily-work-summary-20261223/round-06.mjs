const task=await useTaskSpace('报工日汇总-20261223-1320')
const page=task.page('p1')
const w=await page.cdp('Browser.getWindowForTarget',{})
await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
let count=0,multi=0,sum=0,errors=0,shot=false
for(let i=1;i<=1000;i++){
 const data=await page.evaluate(()=>{
  const root=document.querySelector('.work-summary')
  const num=e=>Math.round(Number(e.innerText.replaceAll(',',''))*1e6)
  const groups=[...root.querySelectorAll('tbody')].map(g=>({
   people:[...g.querySelectorAll('td.qty:not(.subtotal)')].map(num),total:num(g.querySelector('.subtotal'))
  }))
  return {groups,last:root.querySelector('.btn-next')?.disabled??true,grand:num(root.querySelector('.grand b')),expected:num(root.querySelector('.totals span:nth-child(2) b'))/1e6}
 })
 for(const g of data.groups){
  count++
  if(g.people.length>1)multi++
  if(g.people.reduce((a,b)=>a+b,0)!==g.total)errors++
  sum+=g.total
 }
 if(!shot&&(multi||data.last)){
  await page.evaluate(()=>{
   const style=document.createElement('style')
   style.id='mask-report'
   style.textContent='body * {visibility:hidden!important} .work-summary,.work-summary * {visibility:visible!important} .work-summary tbody th,.work-summary tbody td:not(.qty):not(.date){visibility:hidden!important}'
   document.head.append(style)
  })
  await page.screenshot({path:new URL('./summary.png',import.meta.url).pathname.slice(1)})
  await page.evaluate(()=>document.querySelector('#mask-report').remove())
  shot=true
 }
 if(data.last){
  console.log({pages:i,count,multi,sum:sum/1e6,errors,expected:data.expected})
  if(count!==data.expected||errors||sum!==data.grand)throw Error('Mismatch')
  break
 }
 await page.click('css=.work-summary .btn-next')
 await page.waitForFunction(n=>Number(document.querySelector('.work-summary .el-pager .is-active')?.innerText)===n,i+1,{timeout:3000})
}
