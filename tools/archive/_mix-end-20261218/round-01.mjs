const NAME='pick-main-material-20261104'
const entry=(await listTaskSpaces()).find(t=>t.name===NAME)
const task=!entry?await createTaskSpace(NAME):entry.ownership==='user'?await claimTaskSpace(NAME):await useTaskSpace(NAME)
const page=task.page('p1')
const {fileURLToPath}=await import('node:url')
const view=async height=>page.cdp('Emulation.setDeviceMetricsOverride',{width:430,height,deviceScaleFactor:1,mobile:true})
const snap=async()=>console.log((await page.snapshot({scope:'full_page'})).slice(-1700))
const shot=async name=>{
 const {windowId}=await page.cdp('Browser.getWindowForTarget',{})
 await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}})
 await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations===1).map(a=>a.finished.catch(()=>{})))})
 await page.screenshot({path:fileURLToPath(new URL('view-'+name+'.png',import.meta.url))})
}

await page.cdp('Network.enable')
await page.cdp('Network.setBypassServiceWorker',{bypass:true})
await page.cdp('Network.setBlockedURLs',{urls:['*/api/*']})
await page.goto('http://localhost:5173/src/main.js')
await page.cdp('Emulation.setDeviceMetricsOverride',{width:390,height:780,deviceScaleFactor:1,mobile:true})
console.log(await page.evaluate(async()=>{
 if (!/javascript|text\/plain/.test(document.contentType)) throw Error('Check Vite')
 document.body.innerHTML='<div id="app" style="height:100vh;overflow:auto"></div>'
 const meta=document.createElement('meta');meta.name='viewport';meta.content='width=device-width,initial-scale=1';document.head.append(meta)
 const deps=async path=>[...(await (await fetch(path)).text()).matchAll(/["'](\/node_modules\/\.vite\/deps\/[^"']+)["']/g)].map(x=>x[1])
 const [vue,pinia,el,...other]=await Promise.all((await deps('/src/main.js')).map(x=>import(x)))
 const vr=await import((await deps('/src/router/index.js')).find(x=>x.includes('vue-router')))
 const [runtime,engine,{default:req},{i18n,ensureLocalePack},{default:Mix}]=await Promise.all([
   import('/src/core/panel-runtime.js'),import('/src/business/engine.js'),import('/src/core/request.js'),
   import('/src/i18n/index.js'),import('/src/views/mobile/MobileMixDoc.vue'),import('/src/styles/index.css'),import('/src/styles/skins.css')])
 const user={factory:{code:'YJ_TEST'},account:'test-mix',userInfo:{factory:'YJ_TEST'}}
 const errors=[], calls=[]
 const router=vr.createRouter({history:vr.createMemoryHistory(),routes:[{path:'/mix',component:Mix}]})
 const app=vue.createApp({render:()=>vue.h(vr.RouterView)})
 app.config.errorHandler=e=>errors.push(e.message)
 app.use(pinia.createPinia()).use(router).use(i18n).use(el.ElLoading)
 for(const [k,c] of Object.entries(other.at(-1))) app.component(k,c)
 i18n.global.locale.value='zh-CN'
 runtime.installPanelRuntime(engine)
 runtime.installAppContext({user,tabs:{tabs:[],open(){},close(){}},locale:{locale:'zh-CN'}})
 const state=window.probe={errors,calls,router,app,lang:async l=>{await ensureLocalePack(l);i18n.global.locale.value=l},total:20000}
 const line=(cap)=>{const target=cap?10000:20000
  return {物料编号:'HP-08',物料名称:'HP-08',规格型号:'直径0.8mm',单位:'g',配方比例:'12.05%',应投:20000,剩余应投:20000,
    本批应投:target,称量目标:target,允许误差百分比:3,允许下限:target*0.97,允许上限:target*1.03,实投:state.total,实投物料编号:'HP-08',行id:17,物料批次:'TEST'}}
 req.defaults.adapter=async config=>{
  const limit=config.params?.maxWeight||0
  calls.push(config.url)
  let data
  if(config.url==='/dc/monitor')data={points:[]}
  else if(config.url==='/px/mix/task') data={工单号:'DEMO-TIME',工单行号:1,产品名称:'混料时间演示',产品编码:'DEMO',已混批次:state.pot??0,计量单位:'kg',开始时间:'2026-12-17 09:01',整单应投合计:20,剩余应投合计:20,本批混料重量:limit||20,明细:[line(limit)]}
  else throw Error('unexpected request '+config.url)
  return {config,status:200,data:{code:200,data:structuredClone(data)}}
 }
 await router.replace('/mix?wo=DEMO-TIME&line=1');await router.isReady();app.mount('#app')
 return 'mounted'
}))
await page.waitForFunction(()=>document.querySelector('.mp-line'),undefined,{timeout:5000}).catch(()=>{})
console.log(await page.evaluate(()=>window.probe.errors))
await page.evaluate(()=>document.querySelector('.mp-foot').scrollIntoView({block:'end'}))
await snap()
