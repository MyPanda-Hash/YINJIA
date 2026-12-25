const task = await useTaskSpace('pick-main-material-20261104-rd-rescue')
const page = task.page('p1')
if(!await page.evaluate(()=>location.origin==='http://localhost:5173'&&JSON.parse(localStorage.getItem('mes_user')||'{}').factory==='YJ_TEST'))throw Error('local test only')
const {windowId}=await page.cdp('Browser.getWindowForTarget',{})
await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}})
for(const [no,own] of [['PI-2026-12-0009',true],['PI-2026-11-0148',false]]){
 await page.goto('http://localhost:5173/?final='+no+'#/panelx/list/RD_PROD_INFO?docNo='+no)
 await page.waitForFunction(own=>(own?document.body.innerText.includes('保存为草稿'):document.body.innerText.includes('仅限负责人编辑')),own,{timeout:8000})
 const result=await page.evaluate(()=>({actions:[...document.querySelectorAll('.as-side-btn')].filter(b=>['保存','保存为草稿','删除'].includes(b.textContent.trim())||b.textContent.trim()==='扫描填单').map(b=>[b.textContent.trim(),b.className]),upload:document.body.innerText.includes('上传附件'),edits:document.querySelectorAll('textarea:not([readonly]):not([disabled])').length}))
 console.log(no,result)
 if(result.upload!==own||(!own&&result.actions.length))throw Error('actions')
 await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-rd-rescue-1223-1048/'+(own?'own-final':'other-final')+'.png'})
}
