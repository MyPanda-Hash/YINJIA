const task = await useTaskSpace('yinjia-workshop-20261216')
const page=task.page('p1')
console.log((await page.snapshot()).slice(-1000))
console.log(await page.evaluate(()=>[location.hash,document.body.innerText.slice(-210)]))
