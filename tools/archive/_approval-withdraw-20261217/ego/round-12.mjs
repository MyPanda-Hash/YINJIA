const task = await useTaskSpace('approval-withdraw-20261217-1607')
const page = task.page('p1')
const docNo = 'RO-WD-20261217-1607'
const assertTest = async () => {
  if(!await page.evaluate(no=>location.origin==='http://127.0.0.1:5177' && location.hash.includes('RD_RO_PROTECT') && document.body.innerText.includes('YINJIA-MES·测试库') && document.body.innerText.includes('WD-TEST-1607') && [...document.querySelectorAll('input')].some(i=>/^撤回验证 [AB]$/.test(i.value)),docNo)) throw Error('未选中测试单')
}
await assertTest()
await page.fill('@97','WD-1607')
console.log(await page.evaluate(()=>[...document.querySelectorAll('input,textarea')].filter(e=>e.value==='WD-1607').map(e=>[e.closest('tr')?.outerHTML.slice(0,210),e.value])))
await assertTest()
await page.click('.as-side-btn:text-is("保存")')
await page.waitForFunction(()=>document.querySelector('[data-action="withdraw-approval"],.el-message-box,.el-message--error,.el-message--warning')||document.body.innerText.includes('审批中'),undefined,{timeout:6000}).catch(()=>{})
console.log(await page.evaluate(()=>[document.body.innerText.split('5.测试结论').pop().slice(-300),[...document.querySelectorAll('[data-action="withdraw-approval"]')].map(i=>[i.outerHTML,i.offsetWidth,i.offsetHeight]),[...document.querySelectorAll('input')].filter(i=>i.value.includes('撤回验证')).map(i=>[i.value,i.disabled,i.readOnly])]))
