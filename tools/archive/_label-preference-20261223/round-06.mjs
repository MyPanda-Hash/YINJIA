const task = await useTaskSpace('label-preference-20261223-1225')
const page = task.page('p1')
await page.click('text="打印"')
console.log((await page.snapshot()).split('\n').filter(l=>l.includes('打印')||l.includes('材料码')).slice(-16))
