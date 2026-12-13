const task=await useTaskSpace('YINJIA 本机服务验证 1213')
const page=task.page('p1')
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})}
await page.click('@45')
console.log((await page.snapshot()).split('\n').filter(l=>l.includes('组装领料')))
await page.click('loc=role:button[name*="组装领料"]')
await page.waitForFunction(()=>document.body.innerText.includes('本次请领')||document.body.innerText.includes('用料表缺少'),undefined,{timeout:5000})
console.log(await page.evaluate(()=>[document.title,document.querySelectorAll('.mp-sh-row').length,[...document.querySelectorAll('.mp-sh-row input')].map(e=>e.value),document.body.innerText.includes('本批计划'),document.body.innerText.includes('提交本轮发料')]))
