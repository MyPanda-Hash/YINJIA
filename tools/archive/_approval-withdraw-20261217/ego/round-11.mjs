const task = await useTaskSpace('approval-withdraw-20261217-1607')
const page = task.page('p1')
const docNo = 'RO-WD-20261217-1607'
const assertTest = async () => {
  if(!await page.evaluate(no=>location.origin==='http://127.0.0.1:5177' && location.hash.includes('RD_RO_PROTECT') && document.body.innerText.includes('YINJIA-MES·测试库') && document.body.innerText.includes('WD-TEST-1607') && [...document.querySelectorAll('input')].some(i=>/^撤回验证 [AB]$/.test(i.value)),docNo)) throw Error('未选中测试单')
}
await assertTest()
console.log((await page.snapshot()).split('\n').filter(x=>/去填写|新增数据记录行/.test(x)))
await page.click('text="去填写"')
await page.click('text="＋ 新增数据记录行"')
console.log(await page.evaluate(()=>[...document.querySelectorAll('tr')].slice(-6).map(tr=>[tr.className,tr.innerText,[...tr.querySelectorAll('input,textarea')].slice(0,2).map(el=>[el.value,el.outerHTML.slice(0,150)])])))
console.log((await page.snapshot()).split('\n').filter(l=>/textbox|样品/.test(l)).slice(-16))
