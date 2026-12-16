const task = await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page = task.page('p1')
await page.goto('http://127.0.0.1:5174/#/dashboard')
await page.reload()
await page.waitForFunction(()=>document.querySelector('.tabsbar .tab.active')?.innerText.includes('我的桌面'))
console.log(await page.evaluate(async()=>{
 const {default: request}=await import('/src/core/request.js')
 const paths=['/dashboard/stats','/dashboard/capacity','/dashboard/rd','/dashboard/module-docs?module=rd','/dashboard/prod-orders','/dashboard/flow','/qc/materialSummary?panelCode=QC_INSP_REC_DETAIL','/qc/materialSummary?panelCode=QC_SELF_INSP_REC_DETAIL']
 const result=[]
 for(const path of paths){
  try{const {code,data}=await request.get(path);result.push([path,code,Array.isArray(data)?data.length:!!data])}
  catch(e){result.push([path,'error'])}
 }
 return result
}))
await page.goto('http://127.0.0.1:18090/')
await page.waitForFunction(()=>!!document.querySelector('input,.tabsbar'))
console.log(await page.url(),await page.evaluate(()=>document.querySelector('script[type="module"]')?.getAttribute('src')),(await page.snapshot()).slice(0,122))
