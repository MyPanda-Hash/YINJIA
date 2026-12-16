const task = await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page=task.page('p3')
console.log((await page.snapshot({scope:'full_page'})).slice(-2600))
console.log(await page.evaluate(()=>({hash:location.hash,rows:document.querySelectorAll('.record-basics tr').length,title:document.querySelector('.record-basics')?.outerHTML.slice(0,210)})))
