import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
const task=await useTaskSpace('pick-main-material-20261104')
const page=task.page('p1')
await page.cdp('Network.enable')
await page.cdp('Network.setBlockedURLs',{urls:['*/api/*']})
await page.cdp('Emulation.setDeviceMetricsOverride',{width:1490,height:416,deviceScaleFactor:1,mobile:false})
await page.evaluate(async()=>{await probe.screen('work')})
await page.waitForFunction(()=>document.querySelectorAll('.el-table__row').length===2)
await page.snapshot({scope:'full_page'})
const w = await page.cdp('Browser.getWindowForTarget', {})
if (w?.windowId) await task.cdp('Browser.setWindowBounds', { windowId:w.windowId, bounds:{ windowState:'normal' } })
for (const [locale,title,total,done,pending] of [
  ['zh-CN','请领状态','整单领料','领料完成','待仓库处理'],
  ['en','Request status','Order lines complete','Issue complete','Awaiting warehouse'],
  ['ja','払出依頼状況','指図全体の払出進捗','払出完了','倉庫処理待ち']
]) {
  const result=await page.evaluate(async({locale,title,total})=>{
    await probe.language(locale)
    const frames=async()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
    await frames()
    const heads=[...document.querySelectorAll('.el-table__header th')]
    const index=heads.findIndex(th=>th.textContent.trim()===title)
    const count=heads.findIndex(th=>th.textContent.trim()===total)
    if(index<0||count<0) throw Error('missing header: '+title+' / '+total)
    const scroller=document.querySelector('.el-table .el-scrollbar__wrap')
    const adjustment=heads[index].getBoundingClientRect().x-1312
    scroller.scrollLeft+=adjustment
    await frames()
    await document.fonts.ready
    const rows=[...document.querySelectorAll('.el-table__row')].map(row=>{
      const cell=row.children[index]
      return [cell.innerText.trim(),row.children[count].innerText.trim(),cell.querySelector('[title]')?.title]
    })
    const visible=[index,count].map(i=>{
      const el=heads[i].querySelector('.cell')
      const rect=el.getBoundingClientRect()
      return [el.innerText,el.clientWidth,el.scrollWidth,rect.x]
    })
    return { rows,visible,errors:probe.errors }
  },{locale,title,total})
  console.log(locale,result)
  assert.deepEqual(result.errors,[])
  assert.deepEqual(result.rows.map(r=>r.slice(0,2)),[[done,'1/2'],[pending,'1/2']])
  assert.match(result.rows[1][2],/PR-DEMO-02/)
  assert.ok(result.visible.every(([,w,content,x])=>content<=w&&x>200))
  await page.screenshot({path:fileURLToPath(new URL('./13-work-order-'+locale+'.png',import.meta.url))})
}
console.log((await page.snapshot()).slice(0,200))
