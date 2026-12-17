const task = await useTaskSpace('approval-withdraw-20261217-1607')
const page = task.page('p1')
const docNo = 'RO-WD-20261217-1607'
const assertTest = async () => {
  if(!await page.evaluate(no=>location.origin==='http://127.0.0.1:5177' && location.hash.includes('RD_RO_PROTECT') && document.body.innerText.includes('YINJIA-MES·测试库') && document.body.innerText.includes(no),docNo)) throw Error('未选中测试单')
}
console.log(await page.evaluate(()=>[location.hash,document.body.innerText.slice(-600),[...document.querySelectorAll('.as-side-btn')].map(e=>[e.textContent.trim(),e.className]),[...document.querySelectorAll('input,textarea')].filter(i=>i.value.includes('撤回验证')).map(i=>[i.outerHTML.slice(0,250),i.value])]))
console.log((await page.snapshot()).slice(-740))
console.log((await page.events()).filter(e=>/error|exception/i.test(JSON.stringify(e))).slice(-2).map(e=>JSON.stringify(e).slice(0,390)))
