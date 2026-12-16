const task=await useTaskSpace('rd-save-20261217-0050')
const page=task.page('p1')
const ok=await page.evaluate(()=>{
  const u=JSON.parse(localStorage.getItem('mes_user')||'{}')
  const f=JSON.parse(localStorage.getItem('mes_factory')||'{}')
  return location.origin==='http://36.140.66.163:8090' && u.userName==='admin' && u.factory==='YJ_TEST' && f.code==='YJ_TEST' && [...document.querySelectorAll('[role=button].factory')].some(b=>b.innerText.trim()==='YINJIA-MES·测试库') && document.querySelector('script[type=module]')?.getAttribute('src')==='./assets/index-D8x_zdiM.js'
})
if(!ok)throw Error('测试工厂或现场入口不匹配')
if(!await page.evaluate(()=>location.hash.split('?')[0]==='#/panelx/list/RD_APPROVAL')) throw Error('面板不符')
const snap=await page.snapshot({scope:'full_page'})
if(!snap.includes('第 1/1')||!snap.includes('立项编号以保存结果为准')||!snap.includes('container "草稿"'))throw Error('非单张草稿')
console.log(snap.split('text "立项申请表"').at(-1).split('\n').filter(l=>/textbox|项目名称|立项背景|机型|规格|项目开|项目输|周期|其它要求|自由度|KH00019/.test(l)).slice(0,20))
console.log(await page.evaluate(()=>[...document.querySelectorAll('.as-panel-RD_APPROVAL .as-row input,.as-panel-RD_APPROVAL .as-row textarea')].map(e=>[e.tagName,e.closest('.as-row').innerText.slice(0,19),e.value])))
