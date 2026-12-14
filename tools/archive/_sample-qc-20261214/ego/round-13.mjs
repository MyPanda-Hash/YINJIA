const task = await useTaskSpace('pick-main-material-20261104')
const page = task.page('p1')
const base='http://localhost:5173'
if(new URL(await page.url()).origin!==base||!(await page.evaluate(()=>JSON.parse(localStorage.getItem('mes_factory')||'null')?.code==='YJ_TEST'&&document.body.innerText.includes('YINJIA-MES·测试库')))) throw Error('只在本机测试库执行')
const noSel='.sg-table .as-docno-input input'
const value=()=>page.evaluate(s=>document.querySelector(s)?.value,noSel)
const read=()=>page.evaluate(()=>[...document.querySelectorAll('.sg-td textarea')].map(e=>e.value))
const path='D:/workspace/yinjia/_scratch/ego-sample-qc-20261214/'
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:path+name+'.png'})}
await page.click('text="新增"')
await page.waitForFunction(s=>document.querySelector(s)?.value?.startsWith('admin-'),noSel)
const first=await value()
console.log('created',first)
if(!first.startsWith('admin-2026-12-14-')||first.endsWith('01'))throw Error('单号意外')
const target='Z-TEST-1214-NEW'
const data=['验证样品甲','10×30','3','组装甲','功能甲','背景甲','性能甲','工艺甲','验证样品乙','20×60','5','','功能乙','','','']
await page.fill(noSel,target)
await page.click('text="＋ 新增样品"')
await page.waitForFunction(()=>document.querySelectorAll('.sg-td textarea').length===16)
for(const [i,v] of data.entries())if(v)await page.fill('.sg-td textarea >> nth='+i,v)
if(JSON.stringify(await read())!==JSON.stringify(data)||await value()!==target)throw Error('录入校验失败')
await shot(target+'-before')
await page.click('text="保存为草稿"')
await page.waitForFunction(()=>document.body.innerText.includes('「保存为草稿」成功')||document.querySelector('.el-message--error'),undefined,{timeout:6000}).catch(()=>{})
console.log(await value(),await read(),await page.evaluate(()=>document.querySelector('.el-message')?.innerText))
await shot(target+'-after')
await page.reload()
await page.waitForFunction(([s,no])=>document.querySelector(s)?.value===no,[noSel,target],{timeout:6000}).catch(()=>{})
console.log('reload',await value(),await read())
