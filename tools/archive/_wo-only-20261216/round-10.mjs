const task = await useTaskSpace('wo-bom-tree-1216')
const page = task.page('p1')
console.log((await page.snapshot()).split('\n').filter(l=>/English|日本語|简体中文|中文|menuitem/.test(l)).slice(-12))
console.log(await page.evaluate(()=>document.body.innerText.slice(-220)))
