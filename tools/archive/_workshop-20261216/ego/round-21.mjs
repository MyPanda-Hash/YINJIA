const task = await useTaskSpace('yinjia-workshop-20261216')
const page=task.page('p1')
console.log((await page.snapshot()).split('\n').filter(l=>l.includes('语言')||l.includes('中文')||l.includes('已排产')||l.includes('name="中"')).slice(0,8))
console.log(await page.evaluate(()=>[location.hash,document.querySelector('.scheduled-bom')?.querySelector('.caption')?.innerText,document.querySelector('.mq')?.innerText.slice(0,55)]))
