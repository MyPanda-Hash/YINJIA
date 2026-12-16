const task = await useTaskSpace('pick-main-material-20261104-rd-local-2126')
const page = task.page('p1')
console.log((await page.snapshot()).slice(0,900))
console.log(await page.evaluate(()=>({route:location.hash.split('?')[0],form:document.querySelector('form')?.innerText.slice(0,80),check:document.querySelector('input[type=checkbox]')?.checked})))
