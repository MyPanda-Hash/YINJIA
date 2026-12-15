const task = await useTaskSpace('yinjia-workshop-20261216')
const page=task.page('p1')
console.log((await page.snapshot()).slice(-720));console.log(await page.evaluate(()=>[location.hash,document.querySelector('.mq')?.innerText.slice(0,220),document.querySelector('.el-message')?.innerText]))
