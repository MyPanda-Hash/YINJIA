// 仅本机 Vite。真实组件 + 内存测试单据，HTTP 连接器只在本页被替换。
const NAME='pick-main-material-20261104'
const task = (await listTaskSpaces()).some(t => t.name === NAME) ? await useTaskSpace(NAME) : await createTaskSpace(NAME)
const page = task.page('p1')
const {fileURLToPath} = await import('node:url')
const {default:assert} = await import('node:assert/strict')
const shot = async (name) => {
  await page.waitForFunction(()=>!document.querySelector('.el-message'),undefined,{timeout:8500})
  const {windowId} = await page.cdp('Browser.getWindowForTarget', {})
  await task.cdp('Browser.setWindowBounds', {windowId,bounds:{windowState:'normal'}})
  await page.evaluate(async()=>{
    await document.fonts.ready
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
    await Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations===1).map(a=>a.finished.catch(()=>{})))
  })
  const path=fileURLToPath(new URL('view-'+name+'.png',import.meta.url))
  const clip=await page.evaluate(key=>{
    const selector=({permission:'.perm-table',history:'.el-dialog',confirm:'.el-message-box',approved:'.prod-bom-approval',changed:'.prod-bom-approval','no-permission':'.prod-bom-approval',active:'.prod-bom-approval'})[key]
    if (!selector) return null
    const box=document.querySelector(selector).getBoundingClientRect()
    const side=selector==='.prod-bom-approval'
    const space=side?94:key==='permission'?60:20
    const x=Math.max(0,Math.floor(box.x-16)),y=Math.max(0,Math.floor(box.y-space))
    return {x,y,width:Math.min(innerWidth-x,Math.ceil(box.width+32)),height:Math.min(innerHeight-y,Math.ceil(box.height+space*2)),scale:side?2:1}
  },name)
  if (!clip) await page.screenshot({path})
  else {
    const {writeFile}=await import('node:fs/promises')
    const {cssVisualViewport:v}=await page.cdp('Page.getLayoutMetrics')
    const zoom=v.zoom||1
    const actual={x:clip.x*zoom,y:clip.y*zoom,width:clip.width*zoom,height:clip.height*zoom,scale:clip.scale/zoom}
    const {data}=await page.cdp('Page.captureScreenshot',{format:'png',clip:actual,captureBeyondViewport:true})
    await writeFile(path,Buffer.from(data,'base64'))
  }
}
await page.cdp('Network.enable')
await page.cdp('Network.setBypassServiceWorker', { bypass: true })
await page.cdp('Network.setBlockedURLs', { urls: ['*/api/*'] })
await page.goto('http://localhost:5173/src/main.js', {timeout: 30000})
const content=await page.evaluate(()=>document.contentType)
console.log(content)
if (!/javascript|text\/plain/.test(content)) throw new Error('请检查本地 Vite')
await page.cdp('Emulation.setDeviceMetricsOverride', {width: 1216, height: 848, deviceScaleFactor: 1, mobile: false})
console.log(await page.evaluate(async () => {
  document.body.innerHTML = '<div id="app" style="height:100vh;display:flex;flex-direction:column"></div>'
  const deps = async path => [...(await (await fetch(path)).text()).matchAll(/["'](\/node_modules\/\.vite\/deps\/[^"']+)["']/g)].map(x => x[1])
  const [vue, pinia, el, ...other] = await Promise.all((await deps('/src/main.js')).map(x => import(x)))
  const vr = await import((await deps('/src/router/index.js')).find(x => x.includes('vue-router')))
  const [runtime, engine, {default:req}, {i18n,ensureLocalePack}, {default:Panel}, {default:Org}, {default:History}] = await Promise.all([
    import('/src/core/panel-runtime.js'), import('/src/business/engine.js'), import('/src/core/request.js'),
    import('/src/i18n/index.js'), import('/src/core/views/PanelxList.vue'), import('/src/views/sys/OrgAdmin.vue'),
    import('/src/core/views/ApprovalHistoryDialog.vue'), import('/src/styles/index.css'), import('/src/styles/skins.css'),
  ])
  const panel = 'RD_PROD_INFO', no = 'PI-DEMO-001'
  const record = vue.reactive({
    单据编号: no, 编号: no, 单据状态: '审批中', saved:'Y', 编辑人:'示例编辑员', 单据日期:'2026-12-18',
    立项编号:'RD-DEMO-01', 立项名称:'测试立项', 产品编号:'DEMO-01', 产品名称:'示例产品',
    整体外径:'48±0.5', 整体内径:'15±0.2', 整体长度:'180±1', 炭棒外径:'40±0.5', 炭棒内径:'12±0.2', 炭棒长度:'155±1',
    detail:{items:[
       { id:1, 物料编号:'DEMO-001', 物料名称:'示例外壳', 尺寸规格:'48 × 180 mm', 数量:'1'},
       { id:2, 物料编号:'DEMO-002', 物料名称:'示例炭棒', 尺寸规格:'40 × 155 mm', 数量:'1'},
    ]},
  })
  const user=vue.reactive({isAdmin:false, panelPerms:{[panel]:'view,query,audit'}, visiblePanels:[panel], approvePanels:[panel], userName:'reviewer-demo', realName:'示例审核员', userInfo:{userName:'reviewer-demo'}, fieldPanels:[], selfAuditPanels:[]})
  const role = { id: 91, roleName:'示例审核组', roleCode:'DEMO',isAdmin:false}
  const panelConfig={metadata:{panelName:'产品信息表',docArchive:true,panelPageDto:{tablePages:[{queryFields:[],gridTabs:[]}]},buttonGroups:[]}}
  const actions=[['view','可见'],['query','查询单据'],['add','新增保存'],['modify','申请修改'],['modlog','修改记录'],['del','删除申请'],['export','导出打印'],['audit','审批'],['specapprove','规格书批准'],['field','自定义字段'],['selfaudit','本人自审']]
  const roleData = () => ({modules:[{code:'rd',name:'研发管理',panels:[
    {panelCode:panel,panelName:'产品信息表',hasApproval:true,actions:[...actions,['bomapprove','规格与BOM审批']]},
    {panelCode:'RD_SPEC_DOC',panelName:'产品规格书',hasApproval:true,actions},
  ]}],actions, granted:[{panelCode:panel,perms:user.panelPerms[panel]}]})
  const calls = [], errors=[]
  let status={state:'PENDING'}
  req.defaults.adapter=async config=>{
    const {url,method}=config
    let result=[]
    if (url==='/sys/role/list') result=[role]
    if (url==='/sys/role/91/panels' && method==='get') result=roleData()
    if (url==='/sys/role/91/panels' && method==='post') {
      const row=JSON.parse(config.data).panels.find(r=>r.panelCode===panel)
      user.panelPerms[panel]=row.perms
    }
    if (url==='/px/productBomApproval/approve') {
      if(!user.panelPerms[panel].includes('bomapprove')) throw new Error('unexpected approval')
      calls.push(JSON.parse(config.data))
      status={state:'APPROVED',operator:user.realName,time:'2026-12-18 13:10:04'}
    }
    if (url.startsWith('/px/productBomApproval/')) result=status
    if (url==='/px/getApprovalHistory') result=[{action:'SUBMIT',nodeNo:1,operator:'editor-demo',operatorName:record.编辑人,result:'PENDING',createTime:'2026-12-18 13:00:01'},{action:'BOM_APPROVE',operator:user.userName,operatorName:user.realName,result:'APPROVED',createTime:status.time}]
    return {status:200,data:{code:200,data:result},config}
  }
  const router=vr.createRouter({history:vr.createMemoryHistory(),routes:[{path:'/panelx/list/:panelCode',component:Panel},{path:'/sys/org',component:Org}]})
  const app=vue.createApp({render:()=>vue.h(vr.RouterView)})
  app.config.errorHandler=e=>errors.push(e.message)
  app.use(pinia.createPinia()).use(router).use(i18n).use(el.ElLoading)
  for(const [k,c] of Object.entries(other.at(-1))) app.component(k,c)
  i18n.global.locale.value='zh-CN'
  runtime.installPanelRuntime({...engine,getPanelConfig:async()=>panelConfig,queryFormDataList:async()=>({list:[record],totalSize:1}),callButton:async()=>({编号:no}),getPermMatrix:async()=>({})})
  runtime.installAppContext({user,tabs:{tabs:[],open(){},close(){}},locale:{locale:'zh-CN'}})
  window.probe={user,calls,errors,record,router,app,lang:async l=>{await ensureLocalePack(l);i18n.global.locale.value=l},
      change(){status={state:'CHANGED'};record.整体长度='200±1'}}
  await router.replace('/panelx/list/'+panel)
  await router.isReady()
  app.mount('#app')
  return 'Ready'
}))
await page.waitForFunction(()=>document.querySelector('.prod-bom-approval')?.innerText.includes('待审批'),undefined,{timeout:5000})
console.log(await page.evaluate(()=>({errors:window.probe?.errors?.slice(0,3),side:document.querySelector('.approval-side')?.innerText})))
console.log((await page.snapshot()).slice(0,1100))
assert.equal(await page.evaluate(()=>document.querySelectorAll('.approval-side [data-action="approve-product-bom"]').length),0)
await shot('no-permission')
await page.evaluate(()=>window.probe.router.push('/sys/org'))
await page.waitForFunction(()=>document.body.innerText.includes('示例审核组'),undefined,{timeout:4500})
console.log((await page.snapshot()).slice(-360))
await page.click('text="示例审核组"')
await page.waitForFunction(()=>document.querySelector('th[data-action="bomapprove"]'),undefined,{timeout:4000})
console.log((await page.snapshot()).slice(-720))
await page.click('text="研发管理"')
await page.waitForFunction(()=>!!document.querySelector('th[data-action="bomapprove"]')?.offsetHeight)
const pos=await page.evaluate(()=>document.querySelector('th[data-action="bomapprove"]').cellIndex+1)
const cell='.perm-table tbody tr:first-child td:nth-child('+pos+')'
console.log((await page.snapshot()).slice(-620))
assert.equal(await page.evaluate(s=>document.querySelector(s+' input').checked,cell),false)
await page.click(cell)
assert.equal(await page.evaluate(s=>document.querySelector(s+' input').checked,cell),true)
assert.equal(await page.evaluate(i=>document.querySelectorAll('.perm-table tbody td:nth-child('+i+') input').length,pos),1)
await shot('permission')
await page.click('loc=role:button[name="保存面板权限"]')
await page.waitForFunction(()=>window.probe.user.panelPerms.RD_PROD_INFO.includes('bomapprove'),undefined,{timeout:4500})
await page.evaluate(()=>window.probe.router.push('/panelx/list/RD_PROD_INFO'))
await page.waitForFunction(()=>!!document.querySelector('[data-action="approve-product-bom"]:enabled'))
await shot('active')
await page.cdp('Emulation.setEmulatedMedia',{media:'print'})
try {
 const info=await page.evaluate(()=>({display:getComputedStyle(document.querySelector('.prod-bom-approval')).display,rects:document.querySelector('[data-action="approve-product-bom"]').getClientRects().length}))
 console.log(info);assert.equal(info.rects,0);assert.equal(info.display,'none')
} finally {
 await page.cdp('Emulation.setEmulatedMedia',{media:'screen'})
}
console.log((await page.snapshot()).split('\n').filter(x=>x.includes('BOM')))
await page.click('loc=role:button[name="规格与BOM审批"]')
await page.waitForSelector('.el-message-box')
console.log((await page.snapshot()).slice(-640))
await shot('confirm')
await page.click('loc=role:button[name="确认"]')
await page.waitForFunction(()=>!!document.querySelector('.prod-bom-approval strong'),undefined,{timeout:4000})
const fact=await page.evaluate(()=>({calls:window.probe.calls,history:document.querySelector('.prod-bom-approval').innerText,main:document.querySelector('.approval-side').innerText.includes('审批中'),errs:window.probe.errors}))
console.log(fact)
assert.equal(fact.calls.length,1)
assert.equal(fact.calls[0].items.length,2)
assert.equal(Object.keys(fact.calls[0].head).length,6)
assert.match(fact.history,/示例审核员/)
assert(fact.main)
assert.deepEqual(fact.errs,[])
await page.waitForFunction(()=>!document.querySelector('.el-message-box')?.offsetHeight)
await shot('approved')
console.log((await page.snapshot()).split('\n').filter(x=>x.includes('审批情况')))
await page.click('text="审批情况"')
await page.waitForFunction(()=>document.querySelector('.el-dialog')?.innerText.includes('规格与BOM审批'),undefined,{timeout:4000})
console.log((await page.snapshot()).slice(-660))
await shot('history')
await page.click('loc=role:button[name="关闭"]')
await page.evaluate(()=>{window.probe.record.备注='调整备注，不改审批内容'})
assert.equal(await page.evaluate(()=>document.querySelector('.prod-bom-approval strong')?.innerText),'规格与BOM已审批')
await page.evaluate(()=>{ window.probe.change() })
await page.waitForFunction(()=>document.querySelector('.prod-bom-approval')?.innerText.includes('请先保存规格与BOM'),undefined,{timeout:3000})
assert.equal(await page.evaluate(()=>document.querySelector('[data-action="approve-product-bom"]').disabled),true)
await page.evaluate(()=>window.probe.router.push('/sys/org'))
await page.waitForFunction(()=>!!document.querySelector('.org-admin')||!document.querySelector('.approval-side'))
await page.evaluate(()=>window.probe.router.push('/panelx/list/RD_PROD_INFO'))
await page.waitForFunction(()=>document.querySelector('.prod-bom-approval')?.innerText.includes('需重新审批'),undefined,{timeout:4000})
assert.equal(await page.evaluate(()=>document.querySelector('[data-action="approve-product-bom"]').disabled),false)
await shot('changed')
console.log(await page.evaluate(()=>document.querySelector('.prod-bom-approval')?.innerText))
