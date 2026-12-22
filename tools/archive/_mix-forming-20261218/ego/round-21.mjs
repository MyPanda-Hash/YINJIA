const task = await useTaskSpace('mix-forming-20261218-1237')
const page = task.page('p1')
console.log(await page.evaluate(()=>{const r=[...document.querySelectorAll("tr")].find(t=>t.innerText.includes('YJ-YPS-002'));const parents=[];for(let a=r;a&&parents.length<9;a=a.parentElement){parents.push([a.tagName,a.className,a.innerText.slice(0,50),a.getBoundingClientRect().height])}return parents}))
console.log((await page.snapshot()).split('\n').filter(l=>/10,000|10000|缺少计量|MIX-2026-12-0002/.test(l)).slice(-9))
