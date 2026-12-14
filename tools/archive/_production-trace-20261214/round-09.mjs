const task = await useTaskSpace('production-trace-1441')
const page=task.page('p1')
const query=async value=>{
 await page.fill('form input',value)
 await page.press('form input','Enter')
 await page.waitForFunction(()=>!document.querySelector('.el-loading-mask') && document.body.innerText.includes('匹配工单行'),undefined,{timeout:6000}).catch(()=>{})
 console.log(await page.evaluate(()=>[document.querySelector('form input').value,document.querySelector('aside:last-of-type')?.innerText.slice(0,60),document.querySelector('main')?.innerText.slice(0,470),document.querySelector('[role=alert]')?.innerText]))
}
await query('FI-2026-11-0010')
console.log((await page.snapshot({scope:"full_page"})).slice(-1400))
console.log(await page.evaluate(()=>[document.querySelector('main').getBoundingClientRect().toJSON(),innerHeight,innerWidth]))
