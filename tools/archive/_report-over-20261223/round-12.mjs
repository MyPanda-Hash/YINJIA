const task = await useTaskSpace('YINJIA 报工超产比例 20261223-1327')
const page = task.page('p1')
const shot = async (sel,name)=>{
  const w=await page.cdp('Browser.getWindowForTarget',{})
  if(w.windowId) await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
  const clip=await page.evaluate(async selector=>{
     const el=document.querySelector(selector)
     await Promise.allSettled(document.getAnimations().filter(a=>a.effect?.getTiming().iterations===1).map(a=>a.finished))
     const b=el.getBoundingClientRect()
     return {x:Math.ceil(b.x),y:Math.ceil(b.y),width:Math.floor(b.width)-1,height:Math.floor(b.height)-1}
  },sel)
  const zoom=(await page.cdp('Page.getLayoutMetrics',{})).cssVisualViewport.zoom||1
  for (const k of Object.keys(clip)) clip[k]*=zoom
  console.log(name,clip)
  await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-report-over-20261223-1327/'+name+'.png',clip})
}
await page.click('loc=role:button[name="キャンセル"]')
await page.waitForSelector('.el-dialog:has(.settings-body)',{state:'hidden'})
await page.click('loc=role:button[name="言語切替"]')
await page.waitForSelector('loc=role:menuitem[name="简体中文"]')
await page.click('loc=role:menuitem[name="简体中文"]')
await page.waitForFunction(()=>document.querySelector('.settings-button')?.innerText.includes('生产'))
await shot('.sb-bar','toolbar')
await page.click('.settings-button')
await page.waitForFunction(()=>document.querySelector('.settings-field input')?.value==='3')
await shot('.el-dialog:has(.settings-body)','settings-cn')
await page.click('loc=role:button[name="取消"]')
await page.waitForSelector('.el-dialog:has(.settings-body)',{state:'hidden'})
await page.goto('http://127.0.0.1:8096/#/panelx/list/MOBILE_REPORT')
await page.waitForFunction(()=>document.querySelector('.mp')||document.body.innerText.includes('无权'))
console.log((await page.snapshot()).split('\n').filter(l=>/扫工单|工序报工|查询|测试库/.test(l)).slice(-10))
