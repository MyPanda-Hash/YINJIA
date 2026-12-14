const task = await useTaskSpace('production-trace-1441')
const page=task.page('p1')
console.log((await page.snapshot()).split('\n').filter(s=>s.includes('B-46-09-1')).slice(0,3))
console.log(await page.evaluate(()=>[...document.querySelectorAll('aside button strong')].filter(x=>x.innerText.endsWith(' #1')).map(x=>x.outerHTML)))
