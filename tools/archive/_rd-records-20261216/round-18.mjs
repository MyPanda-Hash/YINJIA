const task = await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page=task.page('p3')
console.log((await page.snapshot({scope:'full_page'})).split('共 9 个模版').at(-1).split('\n').slice(0,44))
