const task=await useTaskSpace('selfmade-delete-20261216-1315')
const page=task.page('p1')
console.log(await page.evaluate(()=>[...document.querySelectorAll('input[type=checkbox]')].slice(0,6).map(el=>[el.closest('td,th')?.className,el.closest('tr')?.innerText.slice(0,39),el.parentElement.getBoundingClientRect().x])))
