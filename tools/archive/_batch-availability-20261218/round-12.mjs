const name = 'pick-main-material-20261104-batch-availability-20261218'
const task = (await listTaskSpaces()).some(s=>s.name===name) ? await useTaskSpace(name) : await createTaskSpace(name)
const page = task.page('p1')
await page.cdp('Network.enable')
await page.cdp('Network.setBlockedURLs', { urls: ['*/api/*'] })
await page.goto('http://localhost:5173/src/styles/index.css?direct', { timeout: 20000 })
const w=await page.cdp('Browser.getWindowForTarget',{})
await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
await page.cdp('Emulation.clearDeviceMetricsOverride')
await page.evaluate(async()=>{
  if (location.origin!=='http://localhost:5173') throw Error('需要本机 Vite')
  document.body.innerHTML='<div id="app"></div>'
  const deps=async path=>[...(await (await fetch(path)).text()).matchAll(/["'](\/node_modules\/\.vite\/deps\/[^"']+)["']/g)].map(m=>m[1])
  const main=await deps('/src/main.js')
  const vue=await import(main.find(x=>x.includes('/vue.js')))
  const vr=await import((await deps('/src/router/index.js')).find(x=>x.includes('vue-router')))
  const {ElLoading}=await import(main.find(x=>x.includes('/element-plus.js')))
  const {installPanelRuntime,PANEL_RUNTIME_METHODS}=await import('/src/core/panel-runtime.js')
  // Vite 热更新后组件与测试入口要使用相同版本的语言包。
  const src=await (await fetch('/src/core/views/BatchSendDialog.vue')).text()
  const langUrl=src.match(/["'](\/src\/i18n\/index\.js[^"']*)["']/)?.[1]
  const {i18n,ensureLocalePack}=await import(langUrl || '/src/i18n/index.js')
  const {default:Dialog}=await import('/src/core/views/BatchSendDialog.vue')
  await Promise.all(main.filter(p=>p.includes('style_css')).map(path=>import(path)))
  await import('/src/styles/index.css')
  await import('/src/styles/skins.css')
  const demo=window.demo={errors:[],requests:[],locale:async l=>{await ensureLocalePack(l);i18n.global.locale.value=l}}
  const item=(n,code,spec,qty,kd,batch,printed=0)=>({
    行号:n+'.0000',物料编码:'YJ-YCYX-'+code,物料名称:'折叠棉',规格型号:spec,订单数量:qty,数量:Math.max(qty-printed,0),
    计量单位:'支',小数位数:0,已送数量:0,已退回数量:0,剩余数量:Math.max(qty-printed,0),金蝶未入库数量:kd,
    在途占用数量:0,已完成:false,已打印数量:printed,批次号:batch,rowKind:'order',lineKey:'DEMO#'+n,
  })
  const a=item(1,'035','44*34*207±0.5mm',3000,1400,'20261218-01',3076)
  const b=item(2,'043','70*57.5*62.5-1mm',1000,1000,'20261218-01',1000)
  const c=item(3,'016','70*50*293-1',3000,3000,'20261218-01')
  const d=item(4,'055','97*80*260-1mm',1400,1400,'20261218-02',1424)
  const printed=(item,id,day,qty,sent)=>({...item,rowKind:'printed',lineKey:item.lineKey+'@'+id,数量:qty,已送数量:sent,
    批次号:'202612'+day+'-01',打印单号:'MQ-DEMO-'+id,打印时间:'2026-12-'+day+' 12:00',可送上限:qty-sent,剩余数量:qty-sent})
  const lines=[a,b,c,d,printed(a,1,16,1600,1600),printed(a,2,17,1476,0),printed(b,3,17,1000,0),printed(d,4,18,1424,0)]
  installPanelRuntime({
    ...Object.fromEntries(PANEL_RUNTIME_METHODS.map(m=>[m,()=>{throw Error(m)}])),
    batchFlowLines:async()=>({lines,overRatio:0.5,batches:[{batchNo:'20261216-02'}]}),
    queryFormDataList:async()=>({list:[]}),errMsg:e=>{demo.errors.push(e.message);return e.message},
    batchFlowGenerate:async payload=>{demo.requests.push(payload);return {编号:'DEMO'}}
  })
  const show=vue.ref(false)
  const app=vue.createApp({render:()=>vue.h(Dialog,{modelValue:show.value,sourcePanel:'PU_ORDER',targetPanel:'QC_RECV',sourceNo:'DEMO-01'})})
  app.config.errorHandler=e=>demo.errors.push(e.message)
  const router=vr.createRouter({history:vr.createMemoryHistory(),routes:[{path:'/',component:Dialog}]})
  await demo.locale('zh-CN')
  app.use(i18n).use(router).use(ElLoading).mount('#app')
  await vue.nextTick()
  show.value=true
})
await page.waitForFunction(()=>window.demo.errors.length||document.querySelector('.bsd-group-toggle'),undefined,{timeout:12000})
console.log(await page.evaluate(()=>({errors:window.demo.errors,counts:document.querySelector('.bsd-count')?.innerText})))
console.log((await page.snapshot()).split('\n').filter(x=>x.includes('1.0000')||x.includes('checkbox')||x.includes('1476')).slice(-18))


console.log(await page.evaluate(()=>({width:innerWidth,height:innerHeight,scale:devicePixelRatio})))
console.log((await page.snapshot()).split('\n').filter(l=>l.includes('批次明细')||l.includes('已选')))
