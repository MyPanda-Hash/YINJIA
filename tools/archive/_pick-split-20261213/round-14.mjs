const task=await useTaskSpace('YINJIA 领料发料分岗 20261213')
const page=task.page('p1')
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})}
const open=async()=>{await page.click('loc=role:button[name="请领"]');await page.click('loc=role:button[name*="组装领料"]');await page.waitForFunction(()=>document.body.innerText.includes('本次请领'))}
const rows=async()=>console.log(await page.evaluate(()=>Array.from(document.querySelectorAll('.mp-sh-row'),e=>e.innerText.replaceAll('\n',' '))))
console.log((await page.snapshot()).split('\n').filter(l=>/收起|模拟审核/.test(l)))
await page.click('loc=role:button[name="收起"]');await page.click('loc=role:button[name="模拟审核待审出库"]')
console.log((await page.snapshot()).split('\n').filter(l=>l.includes('请领')||l.includes('已开单')))
await open();await rows();console.log(await page.evaluate(()=>[...document.querySelectorAll('select option')].map(e=>[e.value,e.textContent])))
