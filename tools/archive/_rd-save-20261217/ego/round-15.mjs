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
if(!snap.includes('客户 · 参照选择')||!snap.includes('KH00019')||!snap.includes('确定导入（0 行）')) throw Error('未筛选')
await page.click('.el-dialog tr.el-table__row .el-checkbox')
const dialog=await page.snapshot({scope:'full_page'})
if(!dialog.includes('确定导入（1 行）')) throw Error('未选中一行')
await page.click('loc=role:button[name="确定导入（1 行）"]')
await page.waitForFunction(()=>document.querySelector('.as-panel-RD_APPROVAL .as-row')?.innerText.includes('自由度'),undefined,{timeout:4000})
const before=await readSheet()
if(before.rows[0].value!=='KH00019 自由度'||before.rows.slice(1).some(e=>e.value))throw Error('客户或空白单错误')
for(const [key,value] of Object.entries(expected)){
 await page.fill('.as-panel-RD_APPROVAL .as-row:has-text("'+key+'") >> '+(key==='项目名称'?'input':'textarea'),value)
}
const sheet=await readSheet()
console.log(sheet)
validate(sheet)
await shot('draft')
