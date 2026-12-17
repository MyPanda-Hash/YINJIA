const task = await useTaskSpace('pick-main-material-20261104-rd-query-1217-1309')
const page = task.page('p1')
if (!await page.evaluate(()=>location.origin==='http://localhost:5173' && document.body.innerText.includes('测试库'))) throw Error('需要本机测试账套')
console.log(await page.evaluate(async ()=>{
  const app=document.querySelector('#app').__vue_app__
  const vu=performance.getEntriesByType('resource').map(e=>e.name).find(n=>n.includes('/vue.js?'))
  const {createVNode,render,reactive,nextTick}=await import(vu)
  const component=(await import('/src/core/views/ApprovalPreviewOverlay.vue')).default
  const mount=document.createElement('div')
  document.body.appendChild(mount)
  // 只在浏览器中复现建单日与申请日不同的情况，不写入测试库。
  const rows=[
    {单据编号:'LXA-2026-12-0005',单据日期:'2026-12-12',文档编号:'C-952026121701',项目名称:'C3项目',客户名:'示例客户',申请立项人:'示例申请人',申请立项日期:'2026-12-17',单据状态:'审批中'},
    {单据编号:'LXA-2026-12-0004',单据日期:'2026-12-17',文档编号:'C-952026121201',项目名称:'C2项目',客户名:'示例客户',申请立项人:'示例申请人',申请立项日期:'2026-12-12',单据状态:'已归档',项目等级:'二级'},
    {单据编号:'LXA-2026-12-0003',单据日期:'2026-12-17',单据状态:'草稿'}
  ]
  const opts={panelCode:'RD_APPROVAL',rows:reactive(rows),subject:'立项申请',ownerKey:'申请立项人',titleText:'立项查询',me:'演示用户',onJump:r=>{mount.dataset.jump=r.单据编号},onClose:()=>render(null,mount)}
  for(const visible of [false,true]){
    const node=createVNode(component,{...opts,visible})
    node.appContext=app._context
    render(node,mount)
    await nextTick()
  }
  return [document.querySelectorAll('.apv-panel').length,document.querySelector('.apv-panel')?.outerHTML.slice(0,142)]
}))
await page.waitForFunction(()=>document.querySelectorAll('.apv-table tbody tr').length===3,undefined,{timeout:4000})
console.log((await page.snapshot()).split('dialog "立项查询"').pop().slice(0,2350))
console.log(await page.evaluate(()=>[...document.querySelectorAll('.apv-table thead th')].map(e=>[e.innerText,e.offsetWidth])))
