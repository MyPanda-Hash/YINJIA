const task=await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page=task.page('p2')
console.log(await page.evaluate(()=>[...document.querySelectorAll('#rd-verify tr')].filter(x=>x.offsetHeight).map(r=>[r.innerText.slice(0,22),r.className,[...r.querySelectorAll('input,textarea')].map(e=>e.tagName+':'+e.maxLength),r.querySelectorAll('.rs-lib-btn').length])))
console.log(await page.evaluate(()=>[...document.querySelectorAll('#rd-verify .rs-label')].filter(x=>x.offsetHeight&&['产品编号','主要性能描述'].includes(x.innerText)).map(x=>x.nextElementSibling?.outerHTML.slice(0,370))))
