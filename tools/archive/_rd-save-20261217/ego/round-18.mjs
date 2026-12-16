const task=await useTaskSpace('rd-save-20261217-0050')
const page=task.page('p1')
const ok=await page.evaluate(()=>{
  const u=JSON.parse(localStorage.getItem('mes_user')||'{}')
  const f=JSON.parse(localStorage.getItem('mes_factory')||'{}')
  return location.origin==='http://36.140.66.163:8090' && u.userName==='admin' && u.factory==='YJ_TEST' && f.code==='YJ_TEST' && [...document.querySelectorAll('[role=button].factory')].some(b=>b.innerText.trim()==='YINJIA-MES·测试库') && document.querySelector('script[type=module]')?.getAttribute('src')==='./assets/index-D8x_zdiM.js'
})
if(!ok)throw Error('测试工厂或现场入口不匹配')
if(!await page.evaluate(()=>location.hash.split('?')[0]==='#/panelx/list/RD_APPROVAL')) throw Error('面板不符')
const snap=await page.snapshot({scope:'full_page'})
if(!snap.includes('第 1/1')||!snap.includes('立项编号以保存结果为准')||!snap.includes('container "草稿"'))throw Error('非单张草稿')
const expected={"项目名称":"EGO-162-20261217-0050","立项背景":"现场测试库立项保存与重开验证 162-0050","机型及应用位置":"测试机型 A，进水端","滤芯/炭棒规格或结构":"33×12×110 mm","项目开发目标":"验证客户、立项编号及中文表单保存","项目输出":"保存及回读结果","开发周期要求":"当日完成","其它要求":"仅供测试，验收后清理"}
const readSheet=()=>page.evaluate(()=>{
 const sheet=document.querySelector('.approval-sheet.as-panel-RD_APPROVAL')
 const info=[...sheet.querySelectorAll('.as-info-row')].find(e=>e.querySelector('.as-info-label')?.innerText==='立项编号')
 return {number:info?.querySelector('.as-info-value')?.innerText?.trim(),rows:[...sheet.querySelectorAll('.as-row')].slice(0,9).map(e=>({label:e.innerText.split('\n')[1],value:e.querySelector('input,textarea')?.value ?? e.innerText.split('\n').slice(2).join(' ')})),notice:[...document.querySelectorAll('.el-message,.el-message-box')].map(e=>e.innerText)}
})
const validate=sheet=>{
 if(sheet.rows.length!==9||sheet.rows[0].value!=='KH00019 自由度'||sheet.rows.slice(1).some(r=>r.value!==expected[r.label]))throw Error('表单值不符')
}
const shot=async name=>{
 const {windowId}=await page.cdp('Browser.getWindowForTarget',{})
 await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}})
 const {fileURLToPath}=await import('node:url')
 await page.screenshot({path:fileURLToPath(new URL('./'+name+'.png',import.meta.url))})
}
validate(await readSheet())
await page.click('text="保存"')
await page.waitForFunction(()=>document.querySelector('.el-message,.el-message-box,.el-notification')||document.body.innerText.includes('审批中'),undefined,{timeout:10000}).catch(()=>{})
console.log(await page.evaluate(()=>[...document.querySelectorAll('.el-message,.el-message-box,.el-notification')].map(e=>e.innerText)))
console.log((await page.snapshot({scope:'full_page'})).split('\n').filter(l=>/审批中|立项编号|LXA-|KH00019|失败|保存成功|确认提交|确定|取号|异常/.test(l)).slice(-13))
