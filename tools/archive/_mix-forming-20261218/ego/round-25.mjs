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
async function preview(code,qty,expected,name) {
const selected=await page.evaluate(c=>[...document.querySelectorAll('label[aria-label="选择当前行"]')].find(el=>el.getBoundingClientRect().height && el.closest('tr')?.innerText.includes(c))?.htmlFor,code)
if(!selected) throw Error('没有匹配到工单行')
if(!await page.evaluate(id=>document.getElementById(id)?.checked,selected)) await page.click('label[for="'+selected+'"]')
await page.click('loc=role:button[name="排产"]')
await page.waitForFunction(c=>[...document.querySelectorAll('.el-dialog tr')].some(t=>t.innerText.includes(c)),code,{timeout:8000})
await page.dblclick('css=.el-dialog tr:has-text("'+code+'")')
const dialog='.el-dialog:has(.prp-demand)'
const input=dialog+' input[role=spinbutton]'
await page.waitForFunction(s=>document.querySelector(s)?.value>0,input,{timeout:7000})
await page.fill(input,qty)
await page.press(input,'Tab')
await page.waitForFunction(([s,v])=>document.querySelector(s+' tr.el-table__row')?.cells[5]?.innerText===v,[dialog,expected],{timeout:4000})
const data=await page.evaluate(s=>{const d=document.querySelector(s); return [d.querySelector('input[role=spinbutton]').value,...[...d.querySelectorAll('tr.el-table__row')].map(r=>[r.cells[1].innerText,r.cells[4].innerText,r.cells[5].innerText])]},dialog)
console.log(data)
if(data[0]!==qty||data[1][2]!==expected||data[2][2]!==qty) throw Error('成型与切炭数量错误')
await takeShot(name,dialog)
await page.click('loc=role:button[name="取消"]')
await page.waitForSelector(dialog,{state:'hidden'})
await page.click('loc=role:button[name="关闭此对话框"]')
await page.waitForFunction(()=>![...document.querySelectorAll('.el-dialog')].some(el=>el.getBoundingClientRect().height),undefined,{timeout:6000})
await page.click('label[for="'+selected+'"]')
}
await preview('T262','919','460','forming-919')
console.log((await page.snapshot()).split('\n').filter(l=>/工单排产|语言|输入查询条件/.test(l)).slice(-6))
