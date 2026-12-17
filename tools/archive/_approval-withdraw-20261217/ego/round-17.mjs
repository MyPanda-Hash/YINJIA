const task = await useTaskSpace('approval-withdraw-20261217-1607')
const page = task.page('p1')
const docNo = 'RO-WD-20261217-1607'
const assertTest = async () => {
  if(!await page.evaluate(no=>location.origin==='http://127.0.0.1:5177' && location.hash.includes('RD_RO_PROTECT') && document.body.innerText.includes('YINJIA-MES·测试库') && document.body.innerText.includes('WD-TEST-1607') && [...document.querySelectorAll('input')].some(i=>/^撤回验证 [AB]$/.test(i.value)),docNo)) throw Error('未选中测试单')
}
async function shot(name){
const w=await page.cdp('Browser.getWindowForTarget',{})
await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
await page.waitForFunction(()=>document.visibilityState==='visible'&&!document.querySelector('.el-message'))
await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))))
console.log(await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-approval-withdraw-20261217-1607/'+name+'.png'}))
}
await assertTest()
const title='input[placeholder="桌面机RO保护测试"]'
await page.fill(title,'撤回验证 B')
console.log(await page.evaluate(sel=>[document.querySelector(sel).value, document.querySelector('.rs-dt td:first-child textarea').value],title))
await shot('03-edited')
await assertTest()
await page.click('.as-side-btn:text-is("保存")')
await page.waitForFunction(()=>document.querySelector('[data-action="withdraw-approval"],.el-message-box,.el-message--error,.el-message--warning')||document.body.innerText.includes('审批中'),undefined,{timeout:6000}).catch(()=>{})
console.log(await page.evaluate(()=>[document.body.innerText.split('5.测试结论').pop().slice(-300),[...document.querySelectorAll('[data-action="withdraw-approval"]')].map(i=>[i.outerHTML,i.offsetWidth,i.offsetHeight]),[...document.querySelectorAll('input')].filter(i=>i.value.includes('撤回验证')).map(i=>[i.value,i.disabled,i.readOnly])]))
await page.waitForFunction(()=>document.body.innerText.includes('撤回验证 B')&&!!document.querySelector('[data-action="withdraw-approval"]'))
await shot('04-resubmitted')
await page.click('.as-side-btn:text-is("审批情况")')
await page.waitForFunction(()=>document.querySelector('.el-dialog')?.innerText.includes('已撤回')||[...document.querySelectorAll('.el-dialog')].some(e=>e.innerText.includes('撤回审批')),undefined,{timeout:3500}).catch(()=>{})
console.log(await page.evaluate(()=>[...document.querySelectorAll('.el-dialog')].filter(e=>e.offsetWidth).map(e=>e.innerText.slice(-550))))
await shot('05-history')
