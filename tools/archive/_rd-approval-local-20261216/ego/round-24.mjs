const task = await useTaskSpace('pick-main-material-20261104-rd-local-2126')
const page = task.page('p1')
const snap = await page.snapshot({scope:'full_page'})
if(!snap.includes('button "YINJIA-MES·测试库"') || !await page.evaluate(()=>location.origin==='http://127.0.0.1:8090' && location.hash.split('?')[0]==='#/panelx/list/RD_APPROVAL')) throw Error('本地立项测试账套校验失败')
if(!snap.includes('第 1/1')||!snap.includes('立项编号以保存结果为准')||!snap.includes('草稿')) throw Error('非已定位的单张草稿')
const readSheet = () => page.evaluate(()=>{
 const sheet = document.querySelector('.approval-sheet.as-panel-RD_APPROVAL')
 const info = [...sheet.querySelectorAll('.as-info-row')].find(e=>e.querySelector('.as-info-label')?.innerText==='立项编号')
 return {number:info?.querySelector('.as-info-value')?.innerText?.trim(),rows:[...sheet.querySelectorAll('.as-row')].slice(0,9).map(e=>({label:e.innerText.split('\n')[1],value:e.querySelector('input,textarea')?.value ?? e.innerText.split('\n').slice(2).join(' ')})),notice:[...document.querySelectorAll('.el-message,.el-message-box')].map(e=>e.innerText)}
})
const expected={"项目名称":"取号验证-本机-20261216-2135","立项背景":"本机测试账套验证，选客户后保存并重新打开。","机型及应用位置":"测试机型 A，进水端","滤芯/炭棒规格或结构":"33*12*110","项目开发目标":"客户、立项编号和中文内容一致","项目输出":"保存回读核对记录","开发周期要求":"当日核验","其它要求":"仅限测试，完成后清理"}
const before=await readSheet()
if(before.rows[0].value!=='KH00019 自由度'||before.rows.slice(1).some(e=>e.value)||JSON.stringify(before.rows.slice(1).map(e=>e.label))!==JSON.stringify(Object.keys(expected))) throw Error(JSON.stringify(before))
for(const [i,value] of Object.values(expected).entries()){
 await page.fill('.as-panel-RD_APPROVAL .as-row '+(i===0?'input':'textarea >> nth='+(i-1)),value)
}
const after=await readSheet()
console.log(after)
if(after.rows.slice(1).some(e=>e.value!==expected[e.label]))throw Error('填写未通过')
const win = await page.cdp('Browser.getWindowForTarget',{})
await task.cdp('Browser.setWindowBounds',{windowId:win.windowId,bounds:{windowState:'normal'}})
const {fileURLToPath} = await import('node:url')
await page.screenshot({path:fileURLToPath(new URL('./draft.png',import.meta.url))})
