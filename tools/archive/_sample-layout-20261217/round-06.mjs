const task = await useTaskSpace('sample-layout-20261217')
const page = task.page('p1')
import {measure} from './measure.mjs'
import assert from 'node:assert/strict'
await page.reload()
await page.waitForFunction(()=>document.querySelectorAll('.as-panel-RD_SAMPLE_EXT .sg-td textarea').length===8)
await page.snapshot()
await measure(task,page,'final')
const metrics=await page.evaluate(async ()=>{
 const sheet=document.querySelector('.as-panel-RD_SAMPLE_EXT')
 const prev=sheet.style.zoom
 const field=sheet.querySelector('.sg-head-row + tr .sg-td:nth-child(7) textarea')
 const row=field.closest('tr')
 const frames=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
 const results=[]
 try {
  field.value='长文本检测12345'.repeat(50)
  for(const scale of ['1','0.96','0.75','1.2']) {
   sheet.style.zoom=scale
   await frames()
   results.push({scale, length:field.value.length, h:field.clientHeight, total:field.scrollHeight,
    overflow:field.scrollWidth-field.clientWidth, gap:row.nextElementSibling.getBoundingClientRect().top-row.getBoundingClientRect().bottom,
    inside: field.getBoundingClientRect().bottom<=row.getBoundingClientRect().bottom})
  }
 } finally { field.value=''; sheet.style.zoom=prev }
 return results
})
console.log(metrics)
assert.ok(metrics.every(m=>m.inside && m.length===500 && m.overflow<=1 && m.total<=m.h+1 && Math.abs(m.gap)<1))
