const task = await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page = task.page('p1')
console.log((await page.snapshot()).split('\n').filter(s=>/打印|采购订单|YJ-|YJ\d+/.test(s)).slice(0,19))
console.log(await page.evaluate(()=>document.body.innerText.slice(0,310)))
