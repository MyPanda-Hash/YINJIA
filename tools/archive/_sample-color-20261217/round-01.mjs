const name='sample-layout-20261217'
const entry=(await listTaskSpaces()).find(t=>t.name===name)
const task=entry?await useTaskSpace(name):await createTaskSpace(name)
const page=task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/RD_SAMPLE_EXT')
await page.waitForFunction(()=>document.querySelector('.as-panel-RD_SAMPLE_EXT .sg-td textarea, input[type=password]'),undefined,{timeout:9000}).catch(()=>{})
console.log((await page.snapshot()).slice(-650))
console.log(await page.evaluate(()=>[...document.querySelectorAll('.as-panel-RD_SAMPLE_EXT .sg-td textarea')].map(t=>[t.value.length,getComputedStyle(t).color])))
