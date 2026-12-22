const task=await useTaskSpace('sample-layout-20261217')
const page=task.page('p1')
import {writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
const {windowId}=await page.cdp('Browser.getWindowForTarget')
await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}})
const result=await page.evaluate(async()=>{
 const table=document.querySelector('.as-panel-RD_SAMPLE_EXT .sg-table')
 const head=table.querySelector('.sg-head-row')
 const fields=[...head.nextElementSibling.querySelectorAll('textarea')]
 if(fields.length!==8 || fields.some(f=>f.value)) throw Error('需空白明细')
 const values=['L: 163.5±0.5mm','3×50×150','20','外壳：69×63×150\n检查上下盖密封。','阻垢','北美款','寿命：5400 L，10 克阻垢料\n余氯去除率 ≥80%，浊度去除率 ≥50%\n流速测试：在进水 0.24 MPa 静压下，流速 ≥3 L/min。','']
 fields.forEach((e,i)=>e.value=values[i])
 head.scrollIntoView({block:'center'})
 await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
 const a=head.getBoundingClientRect(), b=head.nextElementSibling.getBoundingClientRect()
 return {clip:{x:Math.floor(a.left)-1,y:Math.floor(a.top)-1,width:Math.ceil(a.width)+3,height:Math.ceil(b.bottom-a.top)+3,scale:1},
 colors:[...new Set([...fields,...table.querySelectorAll('.sg-info-row input')].map(e=>getComputedStyle(e).color))],
 hint:getComputedStyle(fields[7],'::placeholder').color, ok:fields.every((e,i)=>e.value===values[i] && e.scrollHeight<=e.clientHeight+1)}
})
try {
 console.log(result)
 const {cssVisualViewport:v}=await page.cdp('Page.getLayoutMetrics')
 for(const k of ['x','y','width','height']) result.clip[k]*=v.zoom||1
 const {data}=await page.cdp('Page.captureScreenshot',{format:'png',clip:result.clip})
 await writeFile(new URL('color.png',import.meta.url),Buffer.from(data,'base64'))
 assert.deepEqual(result.colors,['rgb(34, 34, 34)'])
 assert.ok(result.ok && result.hint!==result.colors[0])
} finally {await page.reload()}
