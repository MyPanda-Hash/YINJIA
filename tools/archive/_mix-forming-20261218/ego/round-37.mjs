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
await page.click('loc=role:menuitem[name="简体中文"]')
await page.waitForFunction(()=>document.documentElement.lang==='zh-CN')
await page.fill('input[placeholder="输入查询条件..."]','GD-2026-12-0005')
await page.click('loc=role:button[name="查找"]')
await page.waitForSelector('loc=role:link[name="GD-2026-12-0005"]')
await page.click('loc=role:link[name="GD-2026-12-0005"]')
const s='.el-dialog .wb-trace-block:has(.el-steps)'
await page.waitForFunction(s=>document.querySelector(s)?.innerText.includes('0/460'),s)
await page.waitForFunction(s=>!document.querySelector(s)?.closest('[role=dialog]')?.getAnimations({subtree:true}).some(a=>a.playState==='running'),s,{timeout:3000}).catch(()=>{})
console.log(await page.evaluate(s=>document.querySelector(s)?.innerText,s))
await takeShot('line-progress',s)
await page.click('button[aria-label="关闭此对话框"]')
await page.waitForSelector(s,{state:'hidden'})
console.log(await page.evaluate(()=>document.documentElement.lang))
