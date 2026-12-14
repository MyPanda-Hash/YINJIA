const task = await useTaskSpace('production-trace-1441')
const page=task.page('p1')
console.log((await page.snapshot()).split('\n').filter(s=>s.includes('PL2612080001')||s.includes('3.98')).slice(-7))
console.log(await page.evaluate(()=>[...document.querySelectorAll('input')].map(i=>i.value).filter(v=>v.includes('PL'))))
