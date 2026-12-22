const task = await useTaskSpace('pick-main-material-20261104-rd-query-1217-1309')
const page = task.page('p1')
if(!await page.evaluate(()=>location.origin==='http://127.0.0.1:8090'&&document.body.innerText.includes('YINJIA-MES·测试库')))throw Error('仅限已核验有可复用草稿的本机测试库')
if(!await page.evaluate(()=>document.querySelectorAll('.apv-table tbody tr').length===1 && document.querySelector('.apv-table tbody tr')?.innerText.includes('LXA-2026-11-0031')))throw Error('目标单据不匹配')
await page.click('loc=role:button[name="跳转"]')
await page.waitForSelector('.apv-panel',{state:'hidden'})
await page.waitForFunction(()=>document.querySelector(".approval-sheet.as-panel-RD_APPROVAL .as-info-value") && [...document.querySelectorAll(".approval-sheet.as-panel-RD_APPROVAL .as-info-value")].some(e=>e.innerText.trim()==="C-9520261123"),undefined,{timeout:6000})
console.log((await page.snapshot({scope:'full_page'})).split('\n').filter(s=>/测试库|C-9520261123|2026-11-23|立项编号|登录工厂|登录工作台|未授权|失败|错误|重新登录/.test(s)).slice(-10))
console.log(await page.evaluate(()=>{
 const sheet=document.querySelector('.approval-sheet.as-panel-RD_APPROVAL')
 const matches=sheet?[...sheet.querySelectorAll('input,textarea,span,div,td')].filter(e=>[e.value,e.innerText?.trim()].includes('C-9520261123')):[]
 return {hash:location.hash,sheets:document.querySelectorAll('.approval-sheet.as-panel-RD_APPROVAL').length,number:matches.length,first:matches[0]?.outerHTML.slice(0,120),hasNo:sheet?.innerText.includes('C-9520261123'),alerts:[...document.querySelectorAll('.el-message')].map(e=>e.innerText.slice(0,100))}
}))
