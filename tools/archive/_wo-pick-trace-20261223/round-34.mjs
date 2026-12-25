const task = await useTaskSpace('pick-main-material-20261104-trace-20261223')
const page = task.page('p1')
if(!await page.evaluate(()=>location.origin==='http://127.0.0.1:8098' && JSON.parse(localStorage.getItem('mes_user')||'{}').factory==='YJ_TEST')) throw Error('Local test only')
import { fileURLToPath } from 'node:url'
const w=await page.cdp('Browser.getWindowForTarget',{})
if(w?.windowId) await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
await page.cdp('Emulation.setDeviceMetricsOverride',{width:1216,height:838,deviceScaleFactor:1,mobile:false})
async function shot(file) {
  const rect=await page.evaluate(async()=>{
    const block=document.querySelector('.pick-trace').parentElement
    block.scrollIntoView({block:'center'})
    const wrapper=block.querySelector('.pick-summary .el-scrollbar__wrap')
    wrapper.scrollTop=wrapper.scrollHeight
    await document.fonts.ready
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
    const b=block.getBoundingClientRect()
    return {x:b.x-8,y:b.y-8,width:b.width+16,height:b.height+16}
  })
  const zoom=(await page.cdp('Page.getLayoutMetrics')).cssVisualViewport.zoom||1
  const clip=Object.fromEntries(Object.entries(rect).map(([k,v])=>[k,Math.round(v*zoom)]))
  await page.screenshot({path:fileURLToPath(new URL('./'+file+'.png',import.meta.url)),clip})
}
console.log((await page.snapshot({scope:'full_page'})).split('\n').filter(l=>l.includes('YJ-XWR-031')))
await shot('order-summary')
await page.click('loc=role:button[name="YJ-XWR-031"]')
await page.waitForFunction(()=>document.querySelectorAll('.pick-history .el-table__row').length===5)
await shot('order-detail')
console.log(await page.evaluate(()=>[...document.querySelectorAll('.pick-history .el-table__row')].map(tr=>[...tr.querySelectorAll('td')].map(td=>td.innerText))))
