const task=await useTaskSpace('YINJIA 领料发料分岗 20261213')
const page=task.page('p1')
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})}
const scan=async(code)=>{const input='input[placeholder="扫物料码或输入物料编码"]';await page.fill(input,code);await page.press(input,'Enter');await page.waitForSelector("input[type=number]"); console.log(code,await page.evaluate(()=>document.querySelector("input[type=number]").value))}
const set=async(qty)=>{await page.fill('input[type=number]',String(qty));await page.press('input[type=number]','Tab')}
const save=async(qty)=>{await set(qty);await page.click('loc=role:button[name="写入"]');await page.waitForSelector('input[type=number]',{state:'hidden',timeout:4500});console.log(await page.evaluate(()=>window.mockPick.docs[0].领料明细.map(x=>[x.编码,x.数量,x.已提交数量])))}
await shot('partial')
await scan('A'); await save(600);await scan('B');await save(1200)
await page.click('loc=role:button[name="提交本轮发料"]');await page.click('loc=role:button[name="确定提交"]');await page.waitForFunction(()=>window.mockPick.docs[0].轮次.length===2)
console.log(await page.evaluate(()=>[window.mockPick.sheet().行.map(r=>[r.物料编码,r.待发数量,r.待审核数量,r.净已领数量]),document.body.innerText.slice(0,305)]))
await page.click('loc=role:button[name="生产领料申请"]')
console.log((await page.snapshot()).split('\n').slice(-25).join('\n'))
