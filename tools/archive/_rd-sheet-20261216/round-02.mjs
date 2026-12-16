const task=await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page=task.page('p2')
console.log((await page.snapshot()).slice(0,720))
console.log(await page.evaluate(()=>({url:location.hash,inputs:document.querySelectorAll('.rsp-cover-fields input').length, test:document.body.innerText.includes('测试库'), docs:document.querySelector('.rsp-cover-fields')?.outerHTML.slice(0,180), hasViteError:!!document.querySelector('vite-error-overlay'), dependencies:performance.getEntriesByType('resource').map(e=>e.name).filter(n=>n.includes('/vue.js')).slice(-1)})))
