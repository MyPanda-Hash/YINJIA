const task = await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page=task.page('p3')
console.log((await page.snapshot({scope:'full_page'})).split('\n').filter(x=>/新增|样品|小计|共.+条|YINJIA-MES·/.test(x)).slice(-18));console.log(await page.evaluate(()=>[...document.querySelectorAll('button')].filter(x=>x.textContent.trim()==='新增').map(x=>x.outerHTML.slice(0,250))))
