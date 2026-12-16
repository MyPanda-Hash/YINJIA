const task = await useTaskSpace("wo-orders-20261216")
const page = task.page("p1")
console.log(await page.evaluate(()=>document.querySelector('.bom-preview')?.innerText.slice(0,210)))
await page.goto('http://localhost:5173/?mobile=1#/m')
