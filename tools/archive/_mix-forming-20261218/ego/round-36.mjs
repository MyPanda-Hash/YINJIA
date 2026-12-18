const task = await useTaskSpace('mix-forming-20261218-1237')
const page = task.page('p1')
console.log((await page.snapshot()).split('\n').filter(l=>/简体中文|English|日本語|中国語|简体|中文|menuitem/.test(l)).slice(-14))
