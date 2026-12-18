// 仅本地组件预览，屏蔽业务接口及打印。
const NAME='pick-main-material-20261104'
const previous=(await listTaskSpaces()).find(t=>t.name===NAME)
const task=previous?await useTaskSpace(NAME):await createTaskSpace(NAME)
const page=task.page('p1')
const {fileURLToPath}=await import('node:url')
const shot=async name=>{
 const {windowId}=await page.cdp('Browser.getWindowForTarget',{})
 await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}})
 await page.evaluate(async()=>{await document.fonts.ready; await Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations===1).map(a=>a.finished.catch(()=>{})))})
 await page.screenshot({path:fileURLToPath(new URL(name+'.png',import.meta.url))})
}
const view=async height=>page.cdp('Emulation.setDeviceMetricsOverride',{width:430,height,deviceScaleFactor:1.5,mobile:true})
const snap=async()=>console.log((await page.snapshot({scope:'full_page'})).slice(-1500))

await page.cdp('Network.enable')
await page.cdp('Network.setBypassServiceWorker',{bypass:true})
await page.cdp('Network.setBlockedURLs',{urls:['*/api/*']})
await page.goto('http://localhost:5173/@vite/client',{timeout:20000})
await view(560)
console.log(await page.evaluate(async()=>{
 if(!location.href.startsWith('http://localhost:5173/@vite/client')) throw Error('vite')
 const meta=document.createElement('meta')
 meta.name='viewport'; meta.content='width=device-width, initial-scale=1'
 document.head.append(meta)
 document.body.innerHTML='<div id="app" style="height:100vh;overflow:auto"></div>'
 const deps=async path=>[...(await (await fetch(path)).text()).matchAll(/["'](\/node_modules\/\.vite\/deps\/[^"']+)["']/g)].map(x=>x[1])
 const [vue,pinia,el,...other]=await Promise.all((await deps('/src/main.js')).map(x=>import(x)))
 const vr=await import((await deps('/src/router/index.js')).find(x=>x.includes('vue-router')))
 const [{default:req},{i18n},{default:Confirm},{default:Weigh}]=await Promise.all([
  import('/src/core/request.js'),import('/src/i18n/index.js'),import('/src/views/mobile/MobileMixConfirm.vue'),import('/src/views/mobile/MobileSemiPrintDoc.vue'),
  import('/src/styles/index.css'),import('/src/styles/skins.css')
 ])
 const no='PL-DEMO-18'
 const order={混料主单号:'HL-DEMO-18',混料批次:1,配料批次号:'2026121801',批次号:'2026121801',单据编号:no,混料单号:no,工单号:'GD-DEMO-18',工单行号:1,产品编码:'DEMO-01',产品名称:'分次复称示例',计量单位:'kg',投料合计:46.892,配料人:'示例操作员',行数:2,件数:0,已打件数:0,保存时间:'2026-12-18 10:00'}
 const state=window.sample={kg:16.8428,rows:[15,15].map((重量,i)=>({行id:i+1,重量,称量人:'示例操作员',称量时间:'10:0'+(i+1)})),errors:[]}
 const totals=()=>({...order,复称明细:state.rows,复称次数:state.rows.length,复称合计:+state.rows.reduce((s,r)=>s+r.重量,0).toFixed(4),明细:[]})
 req.defaults.adapter=async config=>{
   const b=JSON.parse(config.data||'{}')
   let data
   switch(config.url) {
    case '/px/mix/unconfirmed':data={list:[totals()]};break
    case '/dc/monitor':data={deviceId:7,devices:[{id:7,type:'电子秤'}],points:[{name:'重量',unit:'kg',status:'normal',valueNum:state.kg,at:new Date().toISOString()}]};break
    case '/px/semi/print/doc':data=totals();break
    case '/px/semi/print/append':
      if(b.混料单号!==no || b.最后行id!==2 || b.重量!==state.kg)throw Error('称量参数异常')
      state.rows.push({行id:3,重量:b.重量,称量人:'示例操作员',称量时间:'10:03'})
      data=totals();break
    default:state.errors.push(config.url);throw Error('未模拟的请求')
   }
   return {config,status:200,data:{code:200,data:structuredClone(data)}}
 }
 const router=vr.createRouter({history:vr.createMemoryHistory(),routes:[{path:'/',component:Confirm},{path:'/panelx/list/MOBILE_SEMI_PRINT/doc',component:Weigh}]})
 const app=vue.createApp({render:()=>vue.h(vr.RouterView)})
 app.config.errorHandler=e=>state.errors.push(e.message)
 app.use(pinia.createPinia()).use(router).use(i18n).use(el.ElLoading)
 for(const [k,c] of Object.entries(other.at(-1)))app.component(k,c)
 i18n.global.locale.value='zh-CN'
 await router.isReady()
 app.mount('#app')
 return state.errors
}))
await page.waitForFunction(()=>document.querySelector('.mc-doc')?.innerText.includes('继续复称'),undefined,{timeout:4000}).catch(()=>{})
await snap()
