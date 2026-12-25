const task = await useTaskSpace('pick-main-material-20261104-trace-20261223')
const page = task.page('p1')
import { fileURLToPath } from 'node:url'
const w=await page.cdp('Browser.getWindowForTarget',{})
if (w?.windowId) await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
await page.cdp('Emulation.setDeviceMetricsOverride',{width:1152,height:768,deviceScaleFactor:1,mobile:false})
async function capture(locale) {
  await page.evaluate(async lang=>{
    // Vite may have loaded a second instance with an HMR timestamp.
    const urls=new Set(performance.getEntriesByType('resource').map(r=>new URL(r.name)).filter(u=>u.pathname==='/src/i18n/index.js').map(u=>u.pathname+u.search))
    for(const url of urls){
      const mod=await import(url)
      await mod.ensureLocalePack(lang)
      mod.i18n.global.locale.value=lang
    }
    await window.sample.setLocale(lang)
    document.querySelector('.pick-trace').parentElement.scrollIntoView({block:'center'})
  },locale)
  await page.waitForFunction(()=>document.querySelectorAll('.pick-history .el-table__row').length===5)
  const info=await page.evaluate(async()=>{
    await document.fonts.ready
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    const el=document.querySelector('.pick-trace')
    const r=el.parentElement.getBoundingClientRect()
    const first=el.querySelector('.el-table__row')
    return {row:[...first.querySelectorAll('td')].map(t=>t.innerText),title:el.previousElementSibling.innerText,
      head:[...el.querySelectorAll('.el-table__header-wrapper th')].map(t=>t.innerText).slice(0,11),
      last:[...el.querySelectorAll('.pick-code')].at(-1).closest('tr').lastElementChild.innerText,count:el.querySelectorAll('.pick-history .el-table__row').length,errors:window.sample.errors,
      clip:{x:Math.max(0,Math.floor(r.x-8)),y:Math.max(0,Math.floor(r.y-8)),width:Math.ceil(r.width+16),height:Math.ceil(r.height+16)}}
  })
  console.log(info)
  if(info.count!==5 || info.errors.length || !info.row.slice(-4).every((v,i)=>v.startsWith(['100','80','5','20'][i]))) throw Error('Mismatched summary')
  if((locale==='zh-CN')!==info.title.startsWith('领料进度')) throw Error('Locale mismatch')
  const zoom=(await page.cdp('Page.getLayoutMetrics')).cssVisualViewport.zoom || 1
  const clip=Object.fromEntries(Object.entries(info.clip).map(([k,v])=>[k,Math.round(v*zoom)]))
  await page.screenshot({path:fileURLToPath(new URL('./final-'+locale+'.png',import.meta.url)),clip})
}
await page.evaluate(()=>{
  const closed={...window.sample.rows[1],物料编码:'CAP-C',物料名称:'下端盖',申请数量:28,实发数量:5,待发数量:0,已结未发数量:23}
  window.sample.rows.push(closed)
  window.sample.line.value=5
})
await page.waitForFunction(()=>document.querySelectorAll('.pick-code').length===3)
console.log((await page.snapshot({scope:'full_page'})).split('\n').filter(l=>l.includes('PP-10')))
if(!await page.evaluate(()=>!!document.querySelector('.pick-history'))) await page.click('loc=role:button[name="PP-10"]')
await page.waitForFunction(()=>document.querySelectorAll('.pick-history .el-table__row').length===5)
for(const lang of ['zh-CN','en','ja']) await capture(lang)
await page.evaluate(()=>{window.sample.line.value=4})
await page.waitForFunction(()=>!!window.sample.delayed)
await page.evaluate(()=>{window.sample.line.value=2})
await page.waitForFunction(()=>document.querySelector('.pick-trace')&&!document.querySelector('.pick-summary'))
await page.evaluate(()=>window.sample.delayed())
await page.waitForFunction(()=>document.querySelector('.wb-tag-line')?.innerText.includes('2'))
const switched=await page.evaluate(()=>[document.querySelector('.pick-trace').innerText,document.querySelectorAll('.pick-summary').length,window.sample.errors])
console.log(switched)
if(!switched[0]||switched[1]||switched[2].length) throw Error('Old data after switching lines')
