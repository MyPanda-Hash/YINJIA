const task = await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page=task.page('p3')
console.log(await page.evaluate(()=>[...document.querySelectorAll('*')].filter(n=>n.childElementCount===0&&n.textContent.trim()==='RO保护').map(n=>n.parentElement.outerHTML.slice(0,550))))
