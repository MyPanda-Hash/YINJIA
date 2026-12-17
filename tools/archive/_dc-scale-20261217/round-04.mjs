const task = await useTaskSpace('电子秤读数核对-1217-1645')
const page = task.page('p1')
// 使用现有测试账套作对照，空白路由只读秤，不打开或提交业务单据。
await page.goto('http://36.140.66.163:8090/#/panelx/list/MOBILE_MIX_SCAN/doc')
await page.waitForFunction(()=>document.querySelector('.mp-scale') && performance.getEntriesByType('resource').filter(r=>r.name.includes('/api/dc/monitor')).length>=3,undefined,{timeout:8000}).catch(()=>{})
console.log(await page.evaluate(()=>({route:location.hash, scale:document.querySelector('.mp-scale')?.innerText, n:document.querySelectorAll('.mp-scale').length, recent:performance.getEntriesByType('resource').filter(r=>r.name.includes('/api/dc/monitor')).slice(-3).map(r=>[new URL(r.name).search,r.responseStatus])})))
console.log((await page.snapshot()).split('\n').filter(l=>l.includes('台车电子秤')||l.includes('读数跳动')||l.includes('等待称重')||l.includes('2.23')||l.includes('测试库')).slice(0,10))
