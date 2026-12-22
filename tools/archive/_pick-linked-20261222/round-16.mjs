import { fileURLToPath } from 'node:url'
const task = await useTaskSpace('pick-main-material-20261104-audit-20261222')
const page = task.page('p1')
const w = await page.cdp('Browser.getWindowForTarget', {})
if (w.windowId) await task.cdp('Browser.setWindowBounds', {windowId:w.windowId,bounds:{windowState:'normal'}})
await page.cdp('Emulation.setDeviceMetricsOverride',{width:430,height:1000,deviceScaleFactor:1.5,mobile:true})
for (const [no,name] of [['LL-2026-12-0011','03-draft'],['LL-2026-12-0006','04-approved'],['LL-2026-11-0010','05-history']]) {
  await page.goto('http://36.140.66.163:8090/#/panelx/list/MOBILE_PICK')
  await page.waitForSelector('.mp-doc')
  await page.snapshot({scope:'full_page'})
  if (!await page.evaluate(()=>!!document.querySelector('.mp-doc.is-done'))) await page.click('.mp-grp-head:has-text("已完成")')
  await page.waitForSelector('.mp-doc.is-done')
  if (!(await page.snapshot({scope:'full_page'})).includes(no)) throw Error('未找到 '+no)
  await page.click('.mp-doc.is-done:has-text("'+no+'")')
  await page.waitForFunction(id=>document.querySelector('.mp-state') && [...document.querySelectorAll('.mp-kv')].some(e=>e.innerText.includes(id)),no)
  const clip=await page.evaluate(async ()=>{
    await document.fonts.ready
    const top=document.querySelector('.mp-state').closest('.mp').querySelector('.mp-top')
    top.scrollIntoView({block:'start',behavior:'instant'})
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
    const rect=top.getBoundingClientRect()
    const end=document.querySelector('.mp-kv').closest('.mp-card').getBoundingClientRect()
    return {x:0,y:Math.max(0,Math.floor(rect.y)),width:innerWidth,height:Math.ceil(Math.min(end.bottom,innerHeight)-Math.max(rect.y,0))}
  })
  await page.screenshot({path:fileURLToPath(new URL('./'+name+'.png',import.meta.url)),clip})
  console.log(no,await page.evaluate(()=>[document.querySelector('.mp-state').innerText,document.querySelector('.mp-times').innerText,document.querySelector('.mp-round')?.innerText]))
}
