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
await page.evaluate(()=>document.querySelector('.mp-op').click())
await page.waitForFunction(()=>document.querySelector('.mp-op.is-active')?.textContent.includes('领料'))
console.log(await page.evaluate(()=>[document.querySelector('.mp-qty input').value,document.querySelector('.mp-card:has(.mp-qty)').innerText]))
console.log((await page.snapshot()).split('\n').filter(l=>/spinbutton|提交报工|超产/.test(l)).slice(-5))
await shot('.mp-card:has(.mp-qty)','first-op')
