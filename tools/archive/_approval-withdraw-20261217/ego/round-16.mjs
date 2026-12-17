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
const checkPending=async()=>{if(!await page.evaluate(()=>location.origin==='http://127.0.0.1:5177' && location.hash.includes('RD_RO_PROTECT')&&document.body.innerText.includes('YINJIA-MES·测试库') && document.body.innerText.includes('WD-TEST-1607') && document.querySelectorAll('[data-action="withdraw-approval"]').length===1)) throw Error('请核对测试单')}
await checkPending()
if(!await page.evaluate(no=>document.querySelector('.el-message-box')?.innerText.includes(no),docNo))throw Error('单号不符')
await shot('02-confirm')
await page.click('loc=role:button[name="确认撤回"]')
await page.waitForFunction(()=>document.body.innerText.includes('保存为草稿')||document.querySelector('.el-message--error'),undefined,{timeout:6000}).catch(()=>{})
console.log(await page.evaluate(()=>[document.body.innerText.split('5.测试结论').pop().slice(-300),[...document.querySelectorAll('[data-action="withdraw-approval"]')].map(i=>[i.outerHTML,i.offsetWidth,i.offsetHeight]),[...document.querySelectorAll('input')].filter(i=>i.value.includes('撤回验证')).map(i=>[i.value,i.disabled,i.readOnly])]))
console.log(await page.evaluate(()=>[...document.querySelectorAll('.rs-dt td:first-child textarea')].map(e=>e.value)))
