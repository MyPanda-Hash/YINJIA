const task=await useTaskSpace('rd-save-20261217-0050')
const page=task.page('p1')
const ok=await page.evaluate(()=>{
  const u=JSON.parse(localStorage.getItem('mes_user')||'{}')
  const f=JSON.parse(localStorage.getItem('mes_factory')||'{}')
  return location.origin==='http://36.140.66.163:8090' && u.userName==='admin' && u.factory==='YJ_TEST' && f.code==='YJ_TEST' && [...document.querySelectorAll('[role=button].factory')].some(b=>b.innerText.trim()==='YINJIA-MES·测试库') && document.querySelector('script[type=module]')?.getAttribute('src')==='./assets/index-D8x_zdiM.js'
})
if(!ok)throw Error('测试工厂或现场入口不匹配')
if(!await page.evaluate(()=>location.hash.split('?')[0]==='#/panelx/list/RD_APPROVAL')) throw Error('面板不符')
await page.goto('http://36.140.66.163:8090/#/dashboard')
await page.reload()
await page.waitForFunction(()=>location.hash==='#/dashboard'&&document.body.innerText.includes('YINJIA-MES·测试库')&&!document.querySelector('.as-panel-RD_APPROVAL'),undefined,{timeout:12000})
console.log(await page.evaluate(()=>[location.hash,document.querySelectorAll('.as-panel-RD_APPROVAL').length,JSON.parse(localStorage.getItem('mes_user')).factory]))
