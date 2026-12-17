console.log((await listTaskSpaces()).filter(s=>s.name==='approval-withdraw-20261217-1607').map(s=>s.ownership))
const task = await useTaskSpace('approval-withdraw-20261217-1607')
const page = task.page('p1')
const docNo = 'RO-WD-20261217-1607'
const assertTest = async () => {
  if(!await page.evaluate(no=>location.origin==='http://127.0.0.1:5177' && location.hash.includes('RD_RO_PROTECT') && document.body.innerText.includes('YINJIA-MES·测试库') && document.body.innerText.includes('WD-TEST-1607') && [...document.querySelectorAll('input')].some(i=>/^撤回验证 [AB]$/.test(i.value)),docNo)) throw Error('未选中测试单')
}
console.log((await page.snapshot()).slice(-1900))
console.log(await page.evaluate(()=>[...document.querySelectorAll('table')].filter(t=>t.innerText.includes('累计流量')).slice(-1).map(t=>[t.className,t.outerHTML.slice(-650),t.querySelector('tbody tr')?.outerHTML.slice(0,430)])))
