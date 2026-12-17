const task = await useTaskSpace('sample-layout-20261217')
const page = task.page('p1')
import {measure} from './measure.mjs'
const widths=[174,136,82,142,82,122,306,144]
const resize=ws=>page.evaluate(ws=>[...document.querySelectorAll('.as-panel-RD_SAMPLE_EXT .sg-table col')].map((e,i)=>{
 const before=e.style.width
 e.style.width=ws[i]
 return before
}),ws)
const original=await resize(widths.map(w=>w+'px'))
try {
 await measure(task,page,'wide')
} finally { await resize(original) }
