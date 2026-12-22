import {page,start,shot,assert} from './review.mjs'
await start(true)
const info=await page.evaluate(async()=>{
  const nodes=[...document.querySelectorAll('.wbs-qr img')]
  await Promise.all(nodes.map(node=>node.decode()))
  return {
    qr:nodes.map(n=>[n.alt,n.offsetWidth,n.offsetHeight]),
    columns:[...document.querySelectorAll('.wbs-tb')].map(t=>t.rows[1].cells.length),
    fits:[...document.querySelectorAll('.wbs-tb td')].every(cell=>cell.scrollHeight<=cell.clientHeight+1 && cell.scrollWidth<=cell.clientWidth+1)
  }
})
console.log(info)
await shot('preview',800)
assert.equal(info.qr.length,4)
assert.deepEqual(info.columns,[9,9])
assert.ok(info.qr.every(([code,w,h])=>w===h && w>=60))
assert.ok(info.fits)
