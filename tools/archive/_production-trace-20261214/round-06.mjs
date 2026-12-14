const task = await useTaskSpace('production-trace-1441')
const page=task.page('p1')
console.log(await page.evaluate(()=>[...document.querySelectorAll('main,form')].map(n=>n.innerText.slice(-700))))
console.log((await page.snapshot()).split('重置"').at(-1).slice(0,430))
