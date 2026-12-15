const task = await useTaskSpace('yinjia-workshop-20261216')
const page=task.page('p1')
console.log((await page.snapshot()).split('\n').filter(l=>/English|简体|日本語|日语|切换语言|英语/.test(l)).slice(-8))
