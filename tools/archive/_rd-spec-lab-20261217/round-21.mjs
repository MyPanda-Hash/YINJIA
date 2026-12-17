const task = await useTaskSpace('pick-main-material-20261104-rd-20261217-1410')
const page = task.page('p1')
if (!await page.evaluate(()=>location.origin==='http://localhost:5173'&&document.body.innerText.includes('测试库')))throw Error('需要测试库')
console.log(await page.evaluate(async()=>{
  const app=document.querySelector('#app').__vue_app__
  const url=performance.getEntriesByType('resource').map(x=>x.name).find(n=>n.includes('/vue.js?'))
  const {createVNode,render,reactive,nextTick}=await import(url)
  const Sheet=(await import('/src/core/views/RecordSheetPanels.vue')).default
  const mount=document.createElement('div')
  mount.id='spec-check'
  mount.style.cssText='position:fixed;inset:0;z-index:1050;background:#fff;overflow:auto;display:flex;justify-content:center'
  document.body.appendChild(mount)
  // 独立挂载实际纸面和标准库，避免更改存量单据。服务端送审另见 RdSpecOrderRollbackTest。
  const head=reactive({产品编号:'TEST',单据状态:'草稿',detail:{items:[
    {表区:'检验要求',检验项目:'表观-尺寸',检验子项:'外径',检验要求:'60±0.5mm'},
    {表区:'检验要求',检验项目:'表观-尺寸',检验子项:'长度',检验要求:'349.5±0.5mm'},
    {表区:'检验要求',检验项目:'功能-强度测试',检验要求:'跌落后检查'},
  ]}})
  const node=createVNode(Sheet,{panelCode:'RD_SPEC_DOC',head,fields:[],detailFields:[],editable:true})
  node.appContext=app._context
  render(node,mount)
  await nextTick()
  return [...mount.querySelectorAll('.rsp-page-tab')].map(e=>[e.innerText,e.outerHTML.slice(0,90)])
}))
console.log((await page.snapshot()).split('\n').filter(l=>/检验项目及标准|检验项目及检验标准|产品信息|修订记录/.test(l)).slice(-9))
