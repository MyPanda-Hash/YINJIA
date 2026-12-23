const task = await useTaskSpace('YINJIA 报工超产比例 20261223-1327')
const page = task.page('p1')
console.log((await page.snapshot()).split('\n').filter(l=>/English|日本語|简体|语言|英语|日语/.test(l)).slice(-14))
console.log(await page.evaluate(()=>document.body.innerText.slice(-186)))
