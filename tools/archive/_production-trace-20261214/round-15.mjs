const task = await useTaskSpace('production-trace-1441')
const page=task.page('p1')
console.log(await page.url(),(await page.snapshot()).split('\n').filter(s=>s.includes('FI-2026-11-0010')||s.includes('生产全流程追溯')||s.includes('产成品入库单')).slice(-7))
console.log(await page.evaluate(()=>[...document.querySelectorAll('input')].map(i=>i.value).filter(v=>v.includes('FI-')).slice(0,3)))
