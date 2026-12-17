const task=await useTaskSpace('sample-layout-20261217')
const page=task.page('p1')
console.log((await page.snapshot()).slice(-900))
console.log(await page.evaluate(()=>[...document.querySelectorAll('.as-panel-RD_SAMPLE_EXT .sg-td textarea')].map(t=>[t.value.length,getComputedStyle(t).color])))
