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
const s='.el-dialog:has(.prp-demand)'
if(!await page.evaluate(s=>document.querySelector(s)?.innerText.includes('round each line up to a whole rod'),s))throw Error('en')
await takeShot('preview-en',s)
await page.keyboard.press('Alt+l')
await page.waitForFunction(()=>document.documentElement.lang!=='en',undefined,{timeout:5500})
console.log(await page.evaluate(s=>[document.documentElement.lang,document.querySelector(s)?.innerText.includes('本数を求めます'),document.querySelector(s+' tr.el-table__row')?.cells[5].innerText],s))
