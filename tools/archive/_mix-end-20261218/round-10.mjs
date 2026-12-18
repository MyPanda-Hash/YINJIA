const task=await useTaskSpace('pick-main-material-20261104')
const page=task.page('p1')
await page.goto('http://36.140.66.163:8090/?release=9a391a77ad')
await page.waitForFunction(()=>!!document.querySelector('#app')?.children.length,undefined,{timeout:18000})
const live=await page.evaluate(()=>({
 entry:[...document.scripts].map(s=>s.getAttribute('src')).find(s=>s?.includes('assets/index-')),
 rendered:document.querySelector('#app')?.innerText?.length>0
}))
console.log(page.label,live)
if (!live.rendered || !live.entry?.endsWith('index-15k6cuDF.js')) throw Error('release')
