const task = await useTaskSpace('电子秤读数核对-1217-1645')
const page = task.page('p1')
console.log(await page.evaluate(()=>({head:document.querySelector('.dc-dev-head')?.innerText,table:document.querySelector('.dc-main .dc-table')?.innerText, devices:document.querySelector('.dc-side')?.innerText.slice(0,360)})))
console.log((await page.snapshot()).split('\n').filter(l=>l.includes('电子秤')||l.includes('DZ-')).slice(0,6))
