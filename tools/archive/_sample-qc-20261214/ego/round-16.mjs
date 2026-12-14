const task = await useTaskSpace('pick-main-material-20261104')
const page = task.page('p1')
const base='http://localhost:5173'
if(new URL(await page.url()).origin!==base||!(await page.evaluate(()=>JSON.parse(localStorage.getItem('mes_factory')||'null')?.code==='YJ_TEST'&&document.body.innerText.includes('YINJIA-MES·测试库')))) throw Error('只在本机测试库执行')
const noSel='.sg-table .as-docno-input input'
const value=()=>page.evaluate(s=>document.querySelector(s)?.value,noSel)
const read=()=>page.evaluate(()=>[...document.querySelectorAll('.sg-td textarea')].map(e=>e.value))
const path='D:/workspace/yinjia/_scratch/ego-sample-qc-20261214/'
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:path+name+'.png'})}
await page.goto('http://127.0.0.1:8090/#/panelx/list/RD_SAMPLE_EXT')
await page.waitForFunction(()=>document.querySelector('.sg-table')||location.hash.startsWith('#/login'),undefined,{timeout:12000}).catch(()=>{})
console.log(await page.evaluate(()=>[location.hash,document.querySelector('script[src*="/assets/index-"]')?.getAttribute('src'),document.querySelectorAll('.sg-table').length]))
console.log((await page.snapshot()).split('\n').filter(r=>r.includes('测试库')||r.includes('登录工厂')).slice(0,3))
