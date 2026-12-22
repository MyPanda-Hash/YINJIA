import { fileURLToPath } from 'node:url'
const target = 'pick-main-material-20261104-audit-20261222'
const existing = (await listTaskSpaces()).find(item=>item.name===target)
const task = existing ? await useTaskSpace(target) : await createTaskSpace(target)
const page = task.page('p1')
const url = 'http://36.140.66.163:8090/#/panelx/list/'
const w = await page.cdp('Browser.getWindowForTarget', {})
if (w.windowId) await task.cdp('Browser.setWindowBounds', {windowId:w.windowId,bounds:{windowState:'normal'}})
await page.cdp('Emulation.setDeviceMetricsOverride',{width:430,height:980,deviceScaleFactor:1.5,mobile:true})
await page.goto(url+'MOBILE_PICK_CREATE')
await page.waitForSelector('.mp-wo-row')
const shot = await page.snapshot({scope:'full_page'})
if (!shot.includes('已开单')) throw Error('请先登录正式账套，检查生产领料申请页面')
if (!await page.evaluate(()=>!!document.querySelector('.mp-wo-row.is-done'))) await page.click('.mp-grp-head:has-text("已开单")')
await page.waitForSelector('.mp-wo-row.is-done')
const current = await page.evaluate(()=>Array.from(document.querySelectorAll('.mp-wo-row'), r=>r.querySelector('.mp-wo-no').innerText.trim()))
async function saveCard(no,file) {
  const rect=await page.evaluate(async id=>{
    const row=[...document.querySelectorAll('.mp-wo-row.is-done')].find(el=>el.querySelector('.mp-wo-no')?.innerText.trim()===id)
    if(!row) throw Error('当前页面未找到 '+id)
    await document.fonts.ready
    row.scrollIntoView({block:'center',behavior:'instant'})
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
    const {x,y,width,height}=row.getBoundingClientRect()
    if(x<0 || y<0 || y+height>innerHeight || x+width>innerWidth) throw Error('工单卡片超出可视区')
    return {x:Math.floor(x),y:Math.floor(y),width:Math.ceil(width),height:Math.ceil(height)}
  },no)
  await page.screenshot({path:fileURLToPath(new URL('./'+file+'.png',import.meta.url)),clip:rect})
}
await saveCard('GD-2026-12-0010 #1','01-pending')
await saveCard('GD-2026-12-0002 #3','02-batches')
await page.goto(url+'MOBILE_PICK')
await page.waitForSelector('.mp-doc')
const list=await page.snapshot({scope:'full_page'})
if(!list.includes('已完成')) throw Error('未找到仓库发料分组')
if(!await page.evaluate(()=>!!document.querySelector('.mp-doc.is-done'))) await page.click('.mp-grp-head:has-text("已完成")')
await page.waitForSelector('.mp-doc.is-done')
const rows = await page.evaluate(()=>Array.from(document.querySelectorAll('.mp-doc'), el=>({
  line:el.querySelector('.mp-doc-wo').innerText.trim(),
  no:el.querySelector('.mp-doc-no').innerText.trim(),
  kind:el.querySelector('.mp-doc-kind').innerText.trim(),
  state:el.querySelector('.mp-doc-state').innerText.trim(),
  done:el.classList.contains('is-done')
})).filter(d=>d.kind==='组装'))
const matched=rows.filter(d=>current.includes(d.line))
console.log({workLines:current.length,assembly:rows.length,linked:matched.length,
  completed:rows.filter(d=>d.done).map(d=>({...d,current:current.includes(d.line)}))})
