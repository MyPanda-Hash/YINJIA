const task = await useTaskSpace('pick-main-material-20261104')
const page = task.page('p1')
const base='http://localhost:5173'
if(new URL(await page.url()).origin!==base||!(await page.evaluate(()=>JSON.parse(localStorage.getItem('mes_factory')||'null')?.code==='YJ_TEST'&&document.body.innerText.includes('YINJIA-MES·测试库')))) throw Error('只在本机测试库执行')
const noSel='.sg-table .as-docno-input input'
const value=()=>page.evaluate(s=>document.querySelector(s)?.value,noSel)
const read=()=>page.evaluate(()=>[...document.querySelectorAll('.sg-td textarea')].map(e=>e.value))
const path='D:/workspace/yinjia/_scratch/ego-sample-qc-20261214/'
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:path+name+'.png'})}
const old=await value()
console.log('before',!!old)
await page.click('text="新增"')
await page.waitForFunction(([s,old])=>document.querySelector(s)?.value?.startsWith('admin-')&&document.querySelector(s).value!==old,[noSel,old],{timeout:6500}).catch(()=>{})
console.log('new',await value(),await read(),await page.evaluate(()=>[...document.querySelectorAll('.el-message')].map(a=>a.innerText)))
