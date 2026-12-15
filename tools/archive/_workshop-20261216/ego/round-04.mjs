const task = await useTaskSpace('yinjia-workshop-20261216')
const page=task.page('p1')
console.log((await page.snapshot({scope:'full_page'})).slice(-720))
console.log(await page.evaluate(()=>[window.innerWidth,document.body.innerText.slice(-205)]))
