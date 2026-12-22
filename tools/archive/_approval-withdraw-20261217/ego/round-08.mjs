const task = await useTaskSpace('approval-withdraw-20261217-1607')
const page = task.page('p1')
const docNo = 'RO-WD-20261217-1607'
const assertTest = async () => {
  if(!await page.evaluate(no=>location.origin==='http://127.0.0.1:5177' && location.hash.includes('RD_RO_PROTECT') && document.body.innerText.includes('YINJIA-MES·测试库') && document.body.innerText.includes(no),docNo)) throw Error('未选中测试单')
}
await page.goto('http://127.0.0.1:5177/#/panelx/list/RD_RO_PROTECT')
await page.waitForFunction(no=>document.body.innerText.includes(no),docNo,{timeout:7000}).catch(()=>{})
console.log((await page.snapshot()).slice(-1900))
console.log(await page.evaluate(()=>[document.body.innerText.slice(-650),[...document.querySelectorAll('input,textarea')].filter(i=>i.value.includes('撤回验证')).map(i=>i.outerHTML.slice(0,280))]))
