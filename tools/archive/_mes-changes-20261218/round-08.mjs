const task=await useTaskSpace('pick-main-material-20261104')
const page=task.page('p1')
const {fileURLToPath}=await import('node:url')
const view=async height=>page.cdp('Emulation.setDeviceMetricsOverride',{width:430,height,deviceScaleFactor:1,mobile:true})
const snap=async()=>console.log((await page.snapshot({scope:'full_page'})).slice(-1700))
const shot=async name=>{
 const {windowId}=await page.cdp('Browser.getWindowForTarget',{})
 await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}})
 await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations===1).map(a=>a.finished.catch(()=>{})))})
 await page.screenshot({path:fileURLToPath(new URL('view-'+name+'.png',import.meta.url))})
}

await page.evaluate(async()=>{
 const req=(await import('/src/core/request.js')).default
 const adapter=req.defaults.adapter
 // 与 MixWeigh.history 的返回字段保持一致
 req.defaults.adapter=async config=>{
   const res=await adapter(config)
   const d=res.data.data
   for(const row of [d,...(d.明细||[])])for(const [i,item] of (row.称量明细||[]).entries()){
     item.称量重量=item.重量
     item.称量人='示例操作员'
     item.称量时间='10:0'+(i+1)
   }
   return res
 }
})
console.log((await page.snapshot({scope:'full_page'})).split('\n').filter(l=>/扫物料|刷新|确认投料/.test(l)))
await page.evaluate(()=>document.querySelector('.mp-top .el-button')?.click())
await page.waitForFunction(()=>document.querySelector('.weigh-history strong')?.textContent.includes('12 kg'),undefined,{timeout:3500})
const input='input[placeholder="扫物料码或输入物料编码"]'
await page.fill(input,'A-58-01|LOT')
await page.press(input,'Enter')
await page.waitForFunction(()=>document.querySelector('.mp-qty')?.innerText.includes('10.8428'),undefined,{timeout:3500})
console.log(await page.evaluate(()=>[...document.querySelectorAll('section.mp-card')].map(e=>[e.offsetHeight,e.innerText.slice(0,50)])))
console.log((await page.snapshot({scope:'full_page'})).split('\n').filter(l=>/记入本秤|称量明细|累计实投|10.8428/.test(l)))
