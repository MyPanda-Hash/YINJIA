const task = await useTaskSpace('wo-onhand-20261221-1453')
const page = task.page('p1')
console.log((await page.snapshot()).split('企业账号').pop().slice(0,1450))
