// Start on Vite with the real dialog, scoped to this page. Everything below uses sample data.
const name='pick-main-material-20261104-trace-20261223'
const space=(await listTaskSpaces()).find(s=>s.name===name)
if(space&&space.ownership!=='agent') throw Error('Space in use')
const task=space ? await useTaskSpace(name) : await createTaskSpace(name)
const page=task.page('p1')
await page.cdp('Network.enable')
await page.cdp('Network.setBlockedURLs',{urls:['*/api/*']})
await page.cdp('Emulation.setDeviceMetricsOverride',{width:1440,height:920,deviceScaleFactor:1,mobile:false})
await page.goto('http://localhost:5173/src/core/request.js')
await page.evaluate(()=>{
  if(location.origin!=='http://localhost:5173') throw Error('Local preview only')
  const mem=new Map([['mes_locale','zh-CN']])
  Object.defineProperty(window,'localStorage',{value:{
    getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,v),removeItem:k=>mem.delete(k)
  }})
})
await page.evaluate(async()=>{
  if (location.origin !== 'http://localhost:5173' || !Object.getOwnPropertyDescriptor(window,'localStorage')?.value) throw Error('Missing isolated storage')
  document.body.innerHTML = '<div id="app"></div>'
  document.title = '生产工单追溯 · 验证样例'
  const src=await (await fetch('/src/main.js')).text()
  const libs=[...src.matchAll(/["'](\/node_modules\/\.vite\/deps\/[^"']+)["']/g)].map(m=>m[1])
  const [vue,pinia,{default:request},{i18n,ensureLocalePack},{default:Dialog}]=await Promise.all([
    import(libs[0]),import(libs[1]),import('/src/core/request.js'),import('/src/i18n/index.js'),
    import('/src/views/modules/plan/WorkOrderTraceDialog.vue'),import('/src/styles/index.css'),import('/src/styles/skins.css')
  ])
  const one={工单行号:1,领料类型:'组装',物料编码:'PP-10',物料名称:'PP 棉滤芯',规格型号:'10 inch',计量单位:'PCS',
    申请数量:100,实发数量:80,待审发料数量:20,已退数量:5,待审退料数量:2,待发数量:20}
  const activity=(类型,单据编号,轮次,数量,状态,时间)=>({
    类型,单据编号,批次号:1,轮次,物料编码:'PP-10',数量,状态,时间:'2026-12-22 '+时间,
    ...(轮次 ? {仓库:'A01',批号:'PC0123'} : {}),...(类型==='退料'?{来源领料单号:'LL-DEMO-001'}:{})
  })
  one.过程明细=[
    activity('申请','PR-DEMO-001',0,100,'未完成','08:00:00'),
    activity('发料','LL-DEMO-001',1,60,'已审核','08:30:00'),
    activity('发料','LL-DEMO-002',2,20,'待审核','09:00:00'),
    activity('退料','LT-DEMO-001',1,5,'已审核','09:20:00'),
    activity('退料','LT-DEMO-002',1,2,'待审核','09:40:00')
  ]
  const two={...one,物料编码:'CAP-A',物料名称:'上端盖',规格型号:'A',实发数量:0,待审发料数量:0,已退数量:0,待审退料数量:0,待发数量:100,
    过程明细:[{...one.过程明细[0],物料编码:'CAP-A'}]}
  const state=window.sample={errors:[],rows:[one,two],line:vue.ref(1),setLocale:async locale=>{
    await ensureLocalePack(locale)
    i18n.global.locale.value=locale
    await vue.nextTick()
  }}
  request.post=async(url,body)=>{
    if (url==='/px/processTask/detail') return {code:200,data:null}
    if (url!=='/px/scheduleBoard/trace'||body.工单号!=='GD-DEMO-001') throw Error('Unexpected request')
    const line=body.工单行id
    if(line===3) return {code:500,message:'demo'}
    if(line===4) await new Promise(resolve=>state.delayed=resolve)
    return {code:200,data:{头:{加工单号:body.工单号,工单行号:line,追溯口径:'按工单行',产品名称:'测试产品',单据状态:'已审核'},
      时间线:[],排产数据:[],完工数据:[],入库单据:[],领料进度:line===2?[]:state.rows,领料数据:[]}}
  }
  const app=vue.createApp({render:()=>vue.h(Dialog,{modelValue:true,code:'GD-DEMO-001',行id:state.line.value})})
  app.config.errorHandler=error=>state.errors.push(error.message)
  app.use(pinia.createPinia()).use(i18n).mount('#app')
  await vue.nextTick()
})
await page.waitForFunction(()=>document.querySelector('.pick-code')||window.sample.errors.length>0,undefined,{timeout:10000})
console.log(await page.evaluate(()=>window.sample.errors))
console.log((await page.snapshot({scope:'full_page'})).split('\n').filter(l=>l.includes('PP-10')))
