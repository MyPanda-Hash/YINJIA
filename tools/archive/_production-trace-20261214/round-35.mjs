const task = await useTaskSpace('production-trace-1441')
const page=task.page('p1')
console.log((await page.snapshot({scope:'full_page'})).split('\n').filter(s=>s.includes('0228 #1 ')))
console.log(await page.evaluate(()=>[...document.querySelectorAll('aside button strong')].map(n=>n.innerText)))
