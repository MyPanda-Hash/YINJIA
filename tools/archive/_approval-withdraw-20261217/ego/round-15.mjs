const task = await useTaskSpace('approval-withdraw-20261217-1607')
const page = task.page('p1')
const checkPending=async()=>{if(!await page.evaluate(()=>location.origin==='http://127.0.0.1:5177' && location.hash.includes('RD_RO_PROTECT')&&document.body.innerText.includes('YINJIA-MES·测试库') && document.body.innerText.includes('WD-TEST-1607') && document.querySelectorAll('[data-action="withdraw-approval"]').length===1)) throw Error('请核对测试单')}
async function shot(name){
const w=await page.cdp('Browser.getWindowForTarget',{})
await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
await page.waitForFunction(()=>document.visibilityState==='visible'&&!document.querySelector('.el-message'))
await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))))
console.log(await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-approval-withdraw-20261217-1607/'+name+'.png'}))
}
await checkPending()
console.log(await page.evaluate(()=>[document.body.innerText.includes('撤回验证 A'),document.body.innerText.includes('WD-1607')]))
await shot('01-pending')
await page.click('[data-action="withdraw-approval"]')
await page.waitForSelector('.el-message-box')
console.log((await page.snapshot()).slice(-630))
