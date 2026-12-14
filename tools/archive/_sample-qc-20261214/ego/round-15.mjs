const task = await useTaskSpace('pick-main-material-20261104')
const page = task.page('p1')
const base='http://localhost:5173'
if(new URL(await page.url()).origin!==base||!(await page.evaluate(()=>JSON.parse(localStorage.getItem('mes_factory')||'null')?.code==='YJ_TEST'&&document.body.innerText.includes('YINJIA-MES·测试库')))) throw Error('只在本机测试库执行')
const noSel='.sg-table .as-docno-input input'
const value=()=>page.evaluate(s=>document.querySelector(s)?.value,noSel)
const read=()=>page.evaluate(()=>[...document.querySelectorAll('.sg-td textarea')].map(e=>e.value))
const path='D:/workspace/yinjia/_scratch/ego-sample-qc-20261214/'
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:path+name+'.png'})}
if(await value()!=='Z-TEST-1214-NEW'||(await read())[0]!=='验证样品甲')throw Error('test number')
const before=await read()
await page.fill(noSel,'Z-TEST-1214-END')
await page.click('text="＋ 新增样品"')
await page.waitForFunction(()=>document.querySelectorAll('.sg-td textarea').length===24)
await page.click('text="保存为草稿"')
await page.waitForFunction(()=>document.querySelectorAll('.sg-td textarea').length===16&&document.body.innerText.includes('「保存为草稿」成功'),undefined,{timeout:4800}).catch(()=>{})
console.log(await value(),await read(),await page.evaluate(()=>document.querySelector('.el-message')?.innerText))
if(JSON.stringify(before)!==JSON.stringify(await read()))throw Error('mismatch')
await page.reload()
await page.waitForFunction(()=>document.querySelectorAll('.sg-td textarea').length===16,undefined,{timeout:5500}).catch(()=>{})
console.log('after reload',await value(),await read())
