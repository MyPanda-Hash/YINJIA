const task = await useTaskSpace('approval-withdraw-20261217-1607')
const page = task.page('p1')
const docNo = 'RO-WD-20261217-1607'
const assertTest = async () => {
  if(!await page.evaluate(no=>location.origin==='http://127.0.0.1:5177' && location.hash.includes('RD_RO_PROTECT') && document.body.innerText.includes('YINJIA-MES·测试库') && document.body.innerText.includes('WD-TEST-1607') && [...document.querySelectorAll('input')].some(i=>/^撤回验证 [AB]$/.test(i.value)),docNo)) throw Error('未选中测试单')
}
await assertTest()
if(await page.evaluate(()=>!!document.querySelector('.rs-dt .rs-empty'))) await page.click('text="＋ 新增数据记录行"')
const controls=await page.evaluate(()=>[...document.querySelectorAll('.rs-dt input,.rs-dt textarea')].map(e=>[e.tagName,e.closest('td').cellIndex,e.value]))
console.log(controls)
if(controls[0]?.[1]!==0) throw Error('样品列不匹配')
await page.fill('.rs-dt td:first-child '+controls[0][0].toLowerCase(),'WD-1607')
console.log(await page.evaluate(()=>document.querySelector('.rs-dt td:first-child :is(input,textarea)').value))
await assertTest()
await page.click('.as-side-btn:text-is("保存")')
await page.waitForFunction(()=>document.querySelector('[data-action="withdraw-approval"],.el-message-box,.el-message--error,.el-message--warning')||document.body.innerText.includes('审批中'),undefined,{timeout:6000}).catch(()=>{})
console.log(await page.evaluate(()=>[document.body.innerText.split('5.测试结论').pop().slice(-300),[...document.querySelectorAll('[data-action="withdraw-approval"]')].map(i=>[i.outerHTML,i.offsetWidth,i.offsetHeight]),[...document.querySelectorAll('input')].filter(i=>i.value.includes('撤回验证')).map(i=>[i.value,i.disabled,i.readOnly])]))
