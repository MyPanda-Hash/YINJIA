const task = await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page=task.page('p3')
console.log((await page.snapshot({scope:'full_page'})).split('\n').filter(x=>/加标水|标准库|加一列|40%|模版/.test(x)).slice(-10));console.log(await page.evaluate(()=>document.querySelectorAll('.slv-bar').length))
