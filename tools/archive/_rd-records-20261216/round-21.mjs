const task = await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page=task.page('p3')
console.log((await page.snapshot({scope:'full_page'})).split('\n').filter(x=>/加一列|加标水|设计|预览/.test(x)).slice(-8));console.log(await page.evaluate(()=>[...document.querySelectorAll('.slv-bar button')].map(n=>n.outerHTML.slice(0,220))))
