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
  console.log(name,clip)
  await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-report-over-20261223-1327/'+name+'.png',clip})
}
await shot('.el-dialog:has(.settings-body)','settings-zh')
for (const v of ['100.01','0','3.25']){
 await page.fill('input[aria-label="允许超产比例"]',v)
 await page.waitForFunction(v=>document.querySelector('.settings-field input')?.value===v,v)
 console.log(await page.evaluate(()=>[document.querySelector('.settings-field input').value,document.querySelector('.settings-body').innerText,document.querySelector('.el-dialog:has(.settings-body) .el-button--primary').disabled]))
}
await page.click('loc=role:button[name="取消"]')
await page.waitForSelector('.el-dialog:has(.settings-body)',{state:'hidden'})
await shot('.sb-bar','quick-schedule')
await page.click('loc=role:button[name="切换语言"]')
console.log((await page.snapshot()).split('\n').filter(l=>/English|日本語|简体/.test(l)).slice(-10))
