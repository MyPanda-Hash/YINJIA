const task=await useTaskSpace('YINJIA 领料发料分岗 20261213')
const page=task.page('p1')
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})}
const a='input[aria-label="A 本次请领"]',b='input[aria-label="B 本次请领"]'
await page.fill(a,'2000');await page.press(a,'Tab')
await page.waitForFunction(()=>document.body.innerText.includes('超出可请领数量'))
console.log(await page.evaluate(()=>[document.querySelector('.mp-sh-row input').value,Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='提交请领').disabled]))
await shot('over-limit')
await page.fill(a,'1000');await page.fill(b,'2000');await page.press(b,'Tab')
await page.waitForFunction(()=>!document.body.innerText.includes('超出可请领数量'))
console.log(await page.evaluate(()=>Array.from(document.querySelectorAll('.mp-sh-row input'),e=>e.value)))
await shot('request')
await page.click('loc=role:button[name="提交请领"]')
console.log((await page.snapshot()).split('\n').slice(-22).join('\n'))
