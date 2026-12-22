const task = await useTaskSpace('pick-main-material-20261104-trace-20261223')
const page = task.page('p1')
if(!await page.evaluate(()=>location.origin==='http://127.0.0.1:8098' && JSON.parse(localStorage.getItem('mes_user')||'{}').factory==='YJ_TEST')) throw Error('Local test only')
await page.snapshot({scope:'full_page'})
await page.click('loc=role:link[name="GD-2026-10-0238"] >> nth=2')
await page.waitForFunction(()=>!!document.querySelector('.pick-code'))
console.log((await page.snapshot({scope:'full_page'})).split('\n').filter(l=>l.includes('YJ-KBL-012')).slice(0,2))
await page.click('loc=role:button[name="YJ-KBL-012"]')
await page.waitForFunction(()=>!!document.querySelector('.pick-history .el-table__row'))
console.log(await page.evaluate(()=>[...document.querySelectorAll('.pick-history .el-table__row')].map(tr=>[...tr.querySelectorAll('td')].map(td=>td.innerText))))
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
await shot('closed')
