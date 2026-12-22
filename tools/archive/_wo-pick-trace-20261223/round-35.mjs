const task = await useTaskSpace('pick-main-material-20261104-trace-20261223')
const page = task.page('p1')
if(!await page.evaluate(()=>location.origin==='http://127.0.0.1:8098' && JSON.parse(localStorage.getItem('mes_user')||'{}').factory==='YJ_TEST')) throw Error('Local test only')
await page.click('css=button[aria-label="关闭此对话框"]')
await page.waitForFunction(()=>!document.querySelector('.el-dialog')?.getClientRects().length)
const query='.wol-query input[placeholder="输入查询条件..."]'
const no='GD-2026-10-0238'
await page.snapshot({scope:'full_page'})
await page.fill(query,no)
await page.click('loc=role:button[name="查找"]')
await page.waitForFunction(id=>{
  const links=[...document.querySelectorAll('.wol-page .el-link')]
  return (links.length&&links.every(l=>l.innerText===id))||!!document.querySelector('.wol-page .el-table__empty-text')
},no,{timeout:7000})
console.log(await page.evaluate(()=>[document.querySelector('.wol-query input[placeholder="输入查询条件..."]').value,document.querySelector('.wol-count')?.innerText,[...document.querySelectorAll('.wol-page .el-link')].map(e=>[e.innerText,e.closest('tr')?.querySelectorAll('td').length])]))

const summaries=[]
for(let index=0;index<4;index++){
  await page.snapshot({scope:'full_page'})
  await page.click('loc=role:link[name="GD-2026-10-0238"] >> nth='+index)
  await page.waitForFunction(()=>document.querySelector('.el-dialog')?.getClientRects().length && !!document.querySelector('.pick-trace'))
  const summary=await page.evaluate(()=>({
    line:document.querySelector('.wb-tag-line')?.innerText,
    materials:[...document.querySelectorAll('.pick-code')].map(e=>[e.closest('tr').querySelectorAll('td')[1].innerText,e.innerText,...[...e.closest('tr').querySelectorAll('td')].slice(-4).map(t=>t.innerText)])
  }))
  summaries.push(summary)
  await page.click('css=button[aria-label="关闭此对话框"]')
  await page.waitForFunction(()=>!document.querySelector('.el-dialog')?.getClientRects().length)
}
console.log(summaries)
if(new Set(summaries.map(s=>s.line)).size!==4 || summaries.some(s=>s.materials.some(m=>s.line!=='工单行号 '+m[0]))) throw Error('Mixed work order lines')
if(!summaries.find(s=>s.line==='工单行号 2')?.materials.some(m=>m[2]==='28'&&m[3]==='5'&&m[5]==='0\n已结未发 23')) throw Error('Wrong closed amount')
