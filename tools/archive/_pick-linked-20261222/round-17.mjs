import { fileURLToPath } from 'node:url'
const task = await useTaskSpace('pick-main-material-20261104-audit-20261222')
const page = task.page('p1')
const w = await page.cdp('Browser.getWindowForTarget', {})
if (w.windowId) await task.cdp('Browser.setWindowBounds', {windowId:w.windowId,bounds:{windowState:'normal'}})
await page.cdp('Emulation.setDeviceMetricsOverride',{width:1512,height:950,deviceScaleFactor:1,mobile:false})
await page.goto('http://36.140.66.163:8090/#/prod/plan/workOrderList')
await page.waitForSelector('.wol-query input[placeholder="输入查询条件..."]')
const query='.wol-query input[placeholder="输入查询条件..."]'
for(const [wo,no,file] of [['GD-2026-12-0010','LL-2026-12-0011','06-trace-draft'],['GD-2026-12-0002','LL-2026-12-0006','07-trace-approved'],['GD-2026-10-0238','','08-old-order']]) {
  await page.snapshot({scope:'full_page'})
  await page.fill(query,wo)
  await page.click('loc=role:button[name="查找"]')
  await page.waitForFunction(({wo,no})=>{
    const count=document.querySelector('.wol-count b')?.innerText
    if(!no) return count==='0' && !!document.querySelector('.wol-page .el-table__empty-text')
    return count==='1' && [...document.querySelectorAll('.wol-page .el-link')].some(e=>e.innerText===wo)
  },{wo,no},{timeout:8000})
  const snap=await page.snapshot({scope:'full_page'})
  console.log(await page.evaluate(()=>[document.querySelector('.wol-query input[placeholder="输入查询条件..."]').value,document.querySelector('.wol-count').innerText]))
  if(no){
    if(!snap.includes(wo)) throw Error('未匹配工单')
    await page.click('loc=role:link[name="'+wo+'"]')
    await page.waitForFunction(id=>[...document.querySelectorAll('.wb-trace-block')].some(e=>e.innerText.includes('领料数据') && e.innerText.includes(id)),no)
  }
  const clip=await page.evaluate(async id=>{
    const el=id?[...document.querySelectorAll('.wb-trace-block')].find(e=>e.innerText.includes('领料数据') && e.innerText.includes(id)).querySelector('.el-table'):document.querySelector('.wol-query')
    await document.fonts.ready
    await Promise.allSettled(document.getAnimations().filter(a=>Number.isFinite(a.effect?.getComputedTiming().endTime)).map(a=>a.finished))
    el.scrollIntoView({block:'center',behavior:'instant'})
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
    const {x,y,width,height}=el.getBoundingClientRect()
    return {x:Math.floor(x),y:Math.floor(y),width:Math.ceil(width),height:Math.ceil(height)}
  },no)
  await page.screenshot({path:fileURLToPath(new URL('./'+file+'.png',import.meta.url)),clip})
  if(no){
    await page.snapshot()
    await page.click('button[aria-label="关闭此对话框"]')
    await page.waitForSelector('button[aria-label="关闭此对话框"]',{state:'hidden'})
  }
}
