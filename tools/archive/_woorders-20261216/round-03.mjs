const task = await useTaskSpace("wo-orders-20261216")
const page = task.page("p1")
console.log(await page.evaluate(()=>[location.hash,document.body.innerText.slice(0,370),document.querySelector('.wbs-tabs')?.outerHTML.slice(0,180)]))
