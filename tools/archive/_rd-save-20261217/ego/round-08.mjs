const task=await useTaskSpace('rd-save-20261217-0050')
const page=task.page('p1')
const ok=await page.evaluate(()=>{
  const u=JSON.parse(localStorage.getItem('mes_user')||'{}')
  const f=JSON.parse(localStorage.getItem('mes_factory')||'{}')
  return location.origin==='http://36.140.66.163:8090' && u.userName==='admin' && u.factory==='YJ_TEST' && f.code==='YJ_TEST' && [...document.querySelectorAll('[role=button].factory')].some(b=>b.innerText.trim()==='YINJIA-MES·测试库') && document.querySelector('script[type=module]')?.getAttribute('src')==='./assets/index-D8x_zdiM.js'
})
if(!ok)throw Error('测试工厂或现场入口不匹配')
if(!await page.evaluate(()=>location.hash.split('?')[0]==='#/panelx/list/RD_APPROVAL')) throw Error('面板不符')
await page.fill('input[placeholder="单据编号/文档编号模糊匹配"]','LXA-2026-11-0032')
await page.click('loc=role:button[name="查询"]')
await page.waitForFunction(()=>[...document.querySelectorAll('.el-message')].some(e=>/已跳转到|未查询到|失败|查询到/.test(e.innerText)),undefined,{timeout:6000}).catch(()=>{})
console.log(await page.evaluate(()=>({msg:[...document.querySelectorAll('.el-message')].map(e=>e.innerText),number:[...document.querySelectorAll('.as-panel-RD_APPROVAL .as-info-row')].find(e=>e.innerText.includes('立项编号'))?.innerText,nav:document.body.innerText.match(/第 [0-9]+\/[0-9]+/)?.[0]})))
console.log((await page.snapshot({scope:'full_page'})).split('\n').filter(l=>/立项申请|单据编号|立项编号|新增|查询|保存|项目名称|客户名|草稿|审批中|第 \d+\//.test(l)).slice(-23).join('\n'))
