// Run with ego-browser. Real Vue components, an isolated in-memory fixture and no MES connection.
const name = 'pick-main-material-20261104'
const existing = (await listTaskSpaces()).find(s=>s.name===name)
if (existing && existing.ownership !== 'agent') throw Error('The task space is in use. Do not touch another session.')
const task = existing ? await useTaskSpace(name) : await createTaskSpace(name)
const page = task.page('p1')
await page.cdp('Network.enable')
await page.cdp('Network.setBlockedURLs', { urls: ['*/api/*'] })
await page.cdp('Page.addScriptToEvaluateOnNewDocument',{source:`
if (location.origin === 'http://localhost:5173') {
  // Shadow the API on this disposable page. No reads or writes to browser storage.
  const mock = new Map([
    ['mes_token','fixture-only'],
    ['mes_locale','zh-CN'],
    ['mes_user', JSON.stringify({ userName:'DEMO', factory:'FIXTURE', pagePerms:{ MOBILE_PICK_CREATE:'create' } })],
  ])
  Object.defineProperty(window,'localStorage',{ value: {
    getItem: k => mock.get(k) ?? null, setItem: (k,v) => mock.set(k,v), removeItem: k => mock.delete(k)
  } })

}
`})
await page.goto('http://localhost:5173/src/core/request.js',{timeout:20000})
await page.cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1.5,mobile:true})
await page.evaluate(async()=>{
  if (location.origin !== 'http://localhost:5173' || !Object.getOwnPropertyDescriptor(window,'localStorage')?.value) throw Error('No isolated origin')
  const viewport = document.createElement('meta')
  viewport.name = 'viewport'
  viewport.content = 'width=device-width, initial-scale=1'
  document.head.append(viewport)
  document.title = '工单请领验证 · 模拟数据'
  document.body.innerHTML = '<div id="app" style="height:100vh;overflow:auto"></div>'
  const deps = async path => [...(await (await fetch(path)).text()).matchAll(/["'](\/node_modules\/\.vite\/deps\/[^"']+)["']/g)].map(m => m[1])
  const [vue, pinia] = await Promise.all((await deps('/src/main.js')).slice(0, 2).map(url => import(url)))
  const vr = await import((await deps('/src/router/index.js')).find(url => url.includes('vue-router')))
  const [{default: req}, {i18n}, {default: Create}, {default: List}, {default: Doc}] = await Promise.all([
    import('/src/core/request.js'), import('/src/i18n/index.js'), import('/src/views/mobile/MobilePickCreate.vue'),
    import('/src/views/mobile/MobilePickList.vue'), import('/src/views/mobile/MobilePickDoc.vue'),
    import('/src/styles/index.css'), import('/src/styles/skins.css')
  ])
  const sample = window.probe = { errors: [], changes: [], polls: [], calls: [], returned: [], stopped: [false,false] }
  const order = { 工单号:'DEMO-002', 产品单位:'件', 排产数量:100, 整单总行数:2, 请领可变更:true }
  const items = [
    { ...order, 工单行号:1, 已开单:false, 产品名称:'滤芯 10 寸', 产品编号:'SAMPLE-10', 产品规格:'10 in' },
    { ...order, 工单行号:2, 已开单:true, 产品名称:'滤芯 20 寸', 产品编号:'SAMPLE-20', 产品规格:'20 in' }
  ]
  const one = { ...items[1], id:101, revision:'r-1', 状态:'未完成', 领料类型:'组装', 批次号:2, 领料单号:'PR-DEMO-02',
    需求项数:1, 已领项数:0, 创建人:'DEMO', 创建时间:'2026-12-21', 领料明细:[{
      行号:1, 编码:'PACK-1', 名称:'包装袋', 单位:'个', 仓库:'示例仓', BOM用量:30, 已提交数量:0, 数量:0
    }] }
  sample.approvals = () => {
    Object.assign(one.领料明细[0], { BOM用量:100, 已提交数量:50, 已审核发料数量:30, 待审核数量:20 })
    Object.assign(one,{ 已提交次数:2, 已领数量合计:50, 已审核发料数量:30, 待审核数量:20 })
    sample.returned = []
  }
  const recall = { 台账id:101, 工单号:one.工单号, 工单行号:2, 领料类型:'组装', 批次号:2, 状态:'未完成', 完成方式:'' }
  sample.addReturns = (...rounds) => rounds.forEach(n => sample.returned.push({
    ...recall, 轮次:n, 轮次id:600+n, 领料单号:'PI-DEMO-0'+n
  }))
  const pending = () => items.map((item,i) => ({
    ...item,
    单据:i ? [one] : [],
    已停请:sample.stopped[i], 请领版本:'v'+sample.changes.length,
    请领状态:!sample.stopped[i] ? '请领中' : i ? '待仓库处理' : '领料完成',
    整单已完成行数:Number(sample.stopped[0]),
    整单已停请行数:sample.stopped.filter(Boolean).length,
    整单可停请行数:sample.stopped.filter(x=>!x).length,
    请领确认人:sample.stopped[i]?'DEMO':'', 请领确认时间:'2026-12-21 15:30',
    请领待办:i?'请领单未结单':'', 请领待办单号:i?one.领料单号:''
  }))
  req.defaults.adapter = async config => {
    let data
    sample.calls.push(config.url)
    switch(config.url) {
      case '/px/reportColumnSettings': data={}; break
      case '/px/workOrderList': data=pending().map((r,i)=>({
        ...r,行id:301+i,物料编码:r.产品编号,物料名称:r.产品名称,需求数量:r.排产数量,
        计划数量:r.排产数量,生产线:'LINE-2',生产状态:'生产中',当前工序:'组装',是否结案:'N'
      })); break
      case '/px/scheduleBoard/dayPlan/data': data={日期:[],行:[]}; break
      case '/px/scheduleBoard/linesSummary': data=[]; break
      case '/px/workOrderList/draft/count': data={数量:0}; break
      case '/px/mobilePick/create/woStatus': data={list:pending()}; break
      case '/px/mobilePick/create/requestState': {
        const body = JSON.parse(config.data)
        if (body.woNo !== order.工单号 || body.请领版本 !== 'v'+sample.changes.length || ![1,2].includes(body.line)) throw Error('invalid change')
        sample.changes.push(body)
        sample.stopped = sample.stopped.map((s,i)=>body.整单||i+1===body.line?body.停止:s)
        data={ok:true}
        break
      }
      case '/px/mobilePick/list': data={open:[one],done:[]}; break
      case '/px/mobilePick/doc': data=one; break
      case '/px/mobilePick/recalls':
        sample.polls.push(config.params.id ?? 0)
        data=sample.returned
        break
      default:
        sample.errors.push(config.url)
        throw Error(config.url)
    }
    return { config, status:200, data:{ code:200, data:structuredClone(data) } }
  }
  const createPath = '/panelx/list/MOBILE_PICK_CREATE'
  const listPath = '/panelx/list/MOBILE_PICK'
  const router = vr.createRouter({ history: vr.createMemoryHistory(), routes: [
    {path:'/work-orders',component:()=>import('/src/views/modules/plan/WorkOrderList.vue')}, {path:createPath,component:Create}, {path:listPath,component:List}, {path:listPath+'/doc',component:Doc}
  ] })
  const app = vue.createApp({ render: () => vue.h(vr.RouterView) })
  app.config.errorHandler = e => sample.errors.push(e.message)
  app.use(pinia.createPinia()).use(router).use(i18n)
  // Vite can timestamp the component's copy of @/i18n separately during HMR.
  sample.language = async locale => {
    const urls = new Set(performance.getEntriesByType('resource').map(e=>e.name).filter(x=>x.includes('/src/i18n/index.js')))
    for (const url of urls) {
      const pack = await import(url)
      await pack.ensureLocalePack(locale)
      pack.i18n.global.locale.value = locale
    }
    await vue.nextTick()
  }
  sample.screen = async view => {
    await router.replace(view==='create'?createPath:view==='work'?'/work-orders':listPath)
    await vue.nextTick()
  }
  await sample.screen('create')
  app.mount('#app')
})
await page.waitForSelector('.pr-state',{timeout:5000})
console.log((await page.snapshot({scope:'full_page'})).slice(-700))
