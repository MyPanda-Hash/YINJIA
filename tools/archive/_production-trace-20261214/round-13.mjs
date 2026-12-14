const task = await useTaskSpace('production-trace-1441')
const page=task.page('p1')
console.log((await page.snapshot()).split('重置"').at(-1).slice(0,330))
console.log(await page.evaluate(()=>[document.querySelector('form input')?.value,document.querySelector('main')?.innerText.slice(-230)]))
