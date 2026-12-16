const task = await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page=task.page('p3')
console.log((await page.snapshot({scope:'full_page'})).split('\n').filter(x=>/RO保护|加标水|实验记录|功能性滤效|首页|RO-2026/.test(x)).slice(-20)); console.log(await page.evaluate(()=>[...document.querySelectorAll('input,textarea')].map(x=>x.value).filter(x=>x.startsWith('RO-2026'))))
