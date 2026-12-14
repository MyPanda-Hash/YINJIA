const task = await useTaskSpace('pick-main-material-20261104')
const page = task.page('p1')
const base='http://localhost:5173'
if(new URL(await page.url()).origin!==base||!(await page.evaluate(()=>JSON.parse(localStorage.getItem('mes_factory')||'null')?.code==='YJ_TEST'&&document.body.innerText.includes('YINJIA-MES·测试库')))) throw Error('只在本机测试库执行')
const noSel='.sg-table .as-docno-input input'
const value=()=>page.evaluate(s=>document.querySelector(s)?.value,noSel)
const read=()=>page.evaluate(()=>[...document.querySelectorAll('.sg-td textarea')].map(e=>e.value))
const path='D:/workspace/yinjia/_scratch/ego-sample-qc-20261214/'
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:path+name+'.png'})}
const target='Z-TEST-1214-NEW'
if(await value()!==target || (await read())[0]!=='验证样品甲')throw Error('测试单号已变化')
const before=await read()
await shot('draft-reloaded')
await page.fill(noSel,'Z-TEST-1214-OLD')
await page.click('text="保存为草稿"')
await page.waitForFunction(()=>!!document.querySelector('.el-message'),undefined,{timeout:5000})
const msg=await page.evaluate(()=>document.querySelector('.el-message')?.innerText)
console.log(msg,'retained',JSON.stringify(before)===JSON.stringify(await read()))
if(!msg.includes('被占用'))throw Error('冲突未拦截')
await page.fill(noSel,target)
await page.click('text="保存为草稿"')
await page.waitForFunction(()=>document.body.innerText.includes('「保存为草稿」成功'))
await page.goto('http://localhost:5173/#/panelx/list/RD_SAMPLE_EXT?docNo='+target)
await page.waitForFunction(s=>document.querySelector(s)?.value==='Z-TEST-1214-NEW'&&!location.hash.includes('?docNo='),noSel)
console.log(await value(),await read())
