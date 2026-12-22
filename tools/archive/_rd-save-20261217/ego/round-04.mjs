const task=await useTaskSpace('rd-save-20261217-0050')
const page=task.page('p1')
const ok=await page.evaluate(()=>{
  const u=JSON.parse(localStorage.getItem('mes_user')||'{}')
  const f=JSON.parse(localStorage.getItem('mes_factory')||'{}')
  return location.origin==='http://36.140.66.163:8090' && u.userName==='admin' && u.factory==='YJ_TEST' && f.code==='YJ_TEST' && [...document.querySelectorAll('[role=button].factory')].some(b=>b.innerText.trim()==='YINJIA-MES·测试库') && document.querySelector('script[type=module]')?.getAttribute('src')==='./assets/index-D8x_zdiM.js'
})
if(!ok)throw Error('测试工厂或现场入口不匹配')
await page.goto('http://36.140.66.163:8090/#/panelx/list/RD_APPROVAL',{timeout:30000})
await page.waitForFunction(()=>document.body.innerText.includes('立项编号')||document.querySelector('.el-message--error'),undefined,{timeout:10000}).catch(()=>{})
console.log((await page.snapshot({scope:'full_page'})).split('\n').filter(l=>/立项申请|单据编号|立项编号|新增|查询|保存|项目名称|客户名|草稿|审批中|第 \d+\//.test(l)).slice(-23).join('\n'))
