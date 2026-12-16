const task = await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page=task.page('p3')
console.log((await page.snapshot({scope:'full_page'})).split('\n').filter(x=>/保存|撤回|标准库|加标水|RO保护|草稿|提示/.test(x)).slice(-26));console.log(await page.evaluate(()=>[...document.querySelectorAll('.rs-lib-btn')].map(x=>x.outerHTML.slice(0,220))))
