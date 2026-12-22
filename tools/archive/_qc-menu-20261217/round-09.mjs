const task = await useTaskSpace('qc-standards-menu-20261217')
const page = task.page('p1')
console.log((await page.snapshot()).split('\n').filter(s=>/English|日本語|中文|切换语言/.test(s)))
console.log(await page.evaluate(()=>[...document.querySelectorAll('.el-dropdown-menu__item')].filter(n=>n.offsetWidth).map(n=>n.innerText)))
