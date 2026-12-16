const task = await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page = task.page('p1')
console.log(await page.evaluate(()=>[...document.querySelectorAll('*')].filter(el=>el.children.length===0&&el.innerText?.trim()==='打印').map(el=>el.parentElement.outerHTML.slice(0,410))))
