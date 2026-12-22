const task = await useTaskSpace('mix-forming-20261218-1237')
const page = task.page('p1')
async function takeShot(name,selector) {
const w=await page.cdp('Browser.getWindowForTarget',{})
if(w?.windowId) await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
const region=await page.evaluate(s=>{const box=[...document.querySelectorAll(s)].find(el=>el.getBoundingClientRect().height>0)?.getBoundingClientRect();return box&&{x:box.x,y:box.y,width:box.width,height:box.height,scale:1}},selector)
if(!region)throw Error('未找到弹窗')
const zoom=(await page.cdp('Page.getLayoutMetrics')).cssVisualViewport.zoom || 1
for (const key of ['x','y','width','height']) region[key]*=zoom
const shot=await page.cdp('Page.captureScreenshot',{format:'png',clip:region,captureBeyondViewport:true})
const fs=await import('node:fs/promises')
await fs.writeFile('D:/workspace/yinjia/_scratch/ego-mix-forming-20261218-1237/'+name+'.png',Buffer.from(shot.data,'base64'))
}
await takeShot('mix-sheet', '.wbs-table')
await page.goto("http://127.0.0.1:8091/#/prod/plan/workOrderList?keyword=GD-2026-11-0034")
await page.waitForFunction(()=>[...document.querySelectorAll('tr.el-table__row')].some(t=>t.getBoundingClientRect().height&&t.innerText.includes('T262')),undefined,{timeout:5500}).catch(()=>{})
console.log((await page.snapshot()).split('\n').filter(l=>/T262|排产"|选择当前行|搜索-产品|查找|切换语言/.test(l)).slice(-11))
console.log(await page.evaluate(()=>[...document.querySelectorAll('label[aria-label="选择当前行"]')].filter(el=>el.getBoundingClientRect().height).map(el=>[el.closest("tr")?.innerText.includes("T262"),el.querySelector('input').checked])))
