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
if(!await page.evaluate(s=>document.querySelector(s)?.innerText.includes('本数を求めます'),s))throw Error('ja')
await takeShot('preview-ja',s)
console.log((await page.snapshot()).split('\n').filter(l=>/言語|キャンセル|閉じる|取り消し|取消/.test(l)).slice(-12))
