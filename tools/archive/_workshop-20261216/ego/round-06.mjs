const task = await useTaskSpace('yinjia-workshop-20261216')
const page=task.page('p1')
console.log((await page.snapshot({scope:'full_page'})).slice(-610))
console.log(await page.evaluate(()=>[location.hash,innerWidth,document.body.scrollWidth,document.body.innerText.slice(0,120)]))
