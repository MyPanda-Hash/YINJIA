const task = await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page=task.page('p3')

for(const p of ['RD_ALKALINE','RD_SCALE','RD_MINERAL','RD_ANTIBACT','RD_SOAK','RD_DROP_PREC','RD_RO_PROTECT']){
 await page.goto('http://127.0.0.1:5174/?rd='+p+'#/panelx/list/'+p)
 await page.waitForFunction(()=>document.querySelector('.record-basics .rs-sample-ctl') || document.querySelector('.record-basics .rs-txt'),undefined,{timeout:5000})
 console.log(p,await page.evaluate(()=>({sheet:document.title,labels:[...document.querySelectorAll('.record-basics .rs-label')].map(x=>x.textContent.trim()),count:document.querySelector('.record-basics .rs-sample-num')?.textContent,inputs:document.querySelectorAll('.record-basics textarea').length})))
}
console.log((await page.snapshot({scope:'full_page'})).split('样品列').slice(0,2).map(x=>x.slice(-360)))
