const task = await useTaskSpace('pick-main-material-20261104-rd-local-2126')
const page = task.page('p1')
console.log(await page.evaluate(()=>[location.origin,location.hash.split('?')[0],document.title,document.body.innerText.slice(0,100)]))
console.log((await page.snapshot()).slice(0,520))
