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
await page.fill('loc=role:spinbutton','16')
await page.press('loc=role:spinbutton','Tab')
console.log(await page.evaluate(()=>[document.querySelector('.mp-qty input').value,document.querySelector('.mp-warn')?.innerText,document.querySelector('.mp-op.is-active')?.innerText]))
if(!await page.evaluate(()=>document.querySelector('.mp-warn')?.innerText==='本次最多可报 15' && Number(document.querySelector('.mp-qty input').value)===16)) throw Error('额度提示与输入不匹配')
await page.click('loc=role:button[name="提交报工"]')
await page.waitForFunction(()=>document.querySelector('.mp-cap-dlg .mp-cap-max')?.textContent==='15')
console.log((await page.snapshot()).split('\n').filter(x=>/改为|本次最多|超出|上限/.test(x)).slice(-8))
await shot('.mp-cap-dlg:has(.mp-cap-max)','over-limit')
