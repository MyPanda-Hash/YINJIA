export async function openSheet(page,panelCode,values={},editable=true) {
  await page.waitForFunction(()=>document.body.innerText.includes('测试库')&&document.querySelector('#app')?.__vue_app__)
  return page.evaluate(async ({panelCode,values,editable}) => {
    if(location.hostname!=='127.0.0.1'||!document.body.innerText.includes('测试库')) throw Error('仅限本机测试库')
    const app=document.querySelector('#app').__vue_app__
    const vu=performance.getEntriesByType('resource').map(e=>e.name).find(n=>n.includes('/vue.js?'))
    const {reactive,createVNode,render,nextTick}=await import(vu)
    const req=(await import('/src/core/request.js')).default
    const {approvalSheetCfg}=await import('/src/core/views/docSheetConfigs.js')
    const {data}=await req.get('/px/getPanelConfig',{params:{panelCode}})
    const Component=(await import(panelCode==='RD_APPROVAL'?'/src/core/views/DocSheet.vue':'/src/core/views/RecordSheetPanels.vue')).default
    const head=reactive({detail:{items:[]},...values})
    const fields=data.dataSchema.fields.map(f=>({...f,code:f.dataName}))
    let scope=document.getElementById('rd-verify')
    if(!scope){
      scope=document.createElement('main')
      scope.id='rd-verify'
      scope.style.cssText='position:fixed;inset:0;background:#f2f5f5;overflow:auto;padding:14px;z-index:1800;display:flex;justify-content:center;align-items:flex-start'
      document.body.appendChild(scope)
    }
    render(null,scope)
    const node=createVNode(Component,{panelCode,head,editable,fields,config:approvalSheetCfg,detailFields:data.detail?.tabs?.[0]?.fields||[]})
    node.appContext=app._context
    render(node,scope)
    await nextTick()
    return {count:scope.querySelectorAll('input,textarea').length, first:scope.firstElementChild?.outerHTML.slice(0,150)}
  },{panelCode,values,editable})
}
export async function screenshot(task,page,name){
 const w=await page.cdp('Browser.getWindowForTarget',{})
 if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
 await page.screenshot({path:new URL(name,import.meta.url).pathname.slice(1)})
}
