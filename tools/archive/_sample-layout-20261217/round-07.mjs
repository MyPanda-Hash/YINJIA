const task = await useTaskSpace('sample-layout-20261217')
const page = task.page('p1')
import {writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
const {windowId}=await page.cdp('Browser.getWindowForTarget')
await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}})
const info=await page.evaluate(()=>{
 const bar=document.querySelector('.as-panel-RD_SAMPLE_EXT .sg-info-row')
 const values=['YJ-2026-12-0000123','示例客户','100','2026-12-17','2026-12-30']
 const fields=[...bar.querySelectorAll('input')]
 fields.forEach((e,i)=>e.value=values[i])
 const b=bar.getBoundingClientRect()
 return {clip:{x:Math.floor(b.left)-1,y:Math.floor(b.top)-1,width:Math.ceil(b.width)+3,height:Math.ceil(b.height)+3,scale:1}, count:fields.length, fits:fields.map(e=>e.scrollWidth<=e.clientWidth)}
})
assert.equal(info.count,5)
console.log(info)
const {cssVisualViewport:v}=await page.cdp('Page.getLayoutMetrics')
for(const k of ['x','y','width','height']) info.clip[k]*=v.zoom||1
const {data}=await page.cdp('Page.captureScreenshot',{format:'png',clip:info.clip})
await writeFile(new URL('info.png',import.meta.url),Buffer.from(data,'base64'))
const result=await page.evaluate(()=>{
 const tr=document.querySelector('.as-panel-RD_SAMPLE_EXT .sg-head-row + tr')
 for(const td of tr.cells){
   const span=document.querySelector('.as-panel-RD_SAMPLE_EXT .sg-info-label').cloneNode(false)
   span.className='sg-ro'
   span.textContent='样品'.repeat(td.cellIndex===6?250:1)
   td.replaceChildren(span)
 }
 const long=tr.cells[6].firstChild
 return {font:getComputedStyle(long).fontSize,inside:long.offsetHeight<tr.offsetHeight && long.scrollWidth<=long.clientWidth}
})
console.log(result)
await page.reload()
assert.ok(result.inside && result.font==='15px')
