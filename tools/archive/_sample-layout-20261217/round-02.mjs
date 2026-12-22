const task = await useTaskSpace('sample-layout-20261217')
const page = task.page('p1')
console.log((await page.snapshot()).slice(-1900))
console.log(await page.evaluate(()=>{
 const paper=document.querySelector('.as-panel-RD_SAMPLE_EXT')
 return { zoom:getComputedStyle(paper).zoom, fields:[...paper.querySelectorAll('.sg-td textarea')].map(t=>t.value.length), sample:paper.querySelector('.sg-td textarea')?.outerHTML.slice(0,200), info:[...paper.querySelectorAll('.sg-info-line')].map(i=>[i.offsetWidth,i.querySelector('input')?.value.length,i.querySelector('input')?.offsetWidth])}
}))
