// Run with ego-browser. Real Vue components, an isolated in-memory fixture and no MES connection.
const name = 'pu-fractional-review-20261221'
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
    ['mes_user', JSON.stringify({ userName:'DEMO', factory:'FIXTURE', pagePerms:{ PU_ORDER:'create' } })],
  ])
  Object.defineProperty(window,'localStorage',{ value: {
    getItem: k => mock.get(k) ?? null, setItem: (k,v) => mock.set(k,v), removeItem: k => mock.delete(k)
  } })

}
`})
await page.goto('http://localhost:5173/src/styles/index.css?direct')
const w = await page.cdp('Browser.getWindowForTarget', {})
await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
await page.cdp('Emulation.setDeviceMetricsOverride', {width: 1920, height: 850, deviceScaleFactor: 1, mobile: false})
await page.evaluate(async () => {
  if (location.origin !== 'http://localhost:5173' || localStorage.getItem("mes_token") !== "fixture-only") throw Error('仅供本机演示')
  document.body.innerHTML = '<div id="app"></div>'
  document.title = '虚构采购订单 · 离线验证'
  const deps = async path => [...(await (await fetch(path)).text()).matchAll(/["'](\/node_modules\/\.vite\/deps\/[^"']+)["']/g)].map(m => m[1])
  const main = await deps('/src/main.js')
  const {createApp, h, ref, nextTick} = await import(main.find(s => s.includes('/vue.js')))
  const {ElLoading} = await import(main.find(s => s.includes('/element-plus.js')))
  const vr = await import((await deps('/src/router/index.js')).find(s => s.includes('vue-router')))
  const {installPanelRuntime, PANEL_RUNTIME_METHODS} = await import('/src/core/panel-runtime.js')
  const src = await (await fetch('/src/core/views/BatchSendDialog.vue')).text()
  const {i18n, ensureLocalePack} = await import(src.match(/["'](\/src\/i18n\/index\.js[^"']*)["']/)?.[1] || '/src/i18n/index.js')
  i18n.global.locale.value = 'zh-CN'
  const {default: Batch} = await import('/src/core/views/BatchSendDialog.vue')
  const {default: Merge} = await import('/src/core/views/GenerateLinesDialog.vue')
  await Promise.all(main.filter(p => p.includes('style_css')).map(path => import(path)))
  await import('/src/styles/index.css')
  await import('/src/styles/skins.css')
  const common = {行号:1, 物料编码:'DEMO-A', 物料名称:'演示原料甲', 计量单位:'kg', 小数位数:3, 订单数量:3.125, 已送数量:0, 已退回数量:0, 金蝶未入库数量:3.125, 已完成:false}
  const free = {...common, rowKind:'order', lineKey:'DEMO-A#7', 批次号:'NEW-BATCH', 数量:0, 剩余数量:0, 已打印数量:3.125, 可送上限:0.625}
  const tag = {...common, rowKind:'printed', lineKey:'DEMO-A#7@1', 批次号:'SAMPLE-001', 数量:3.125, 剩余数量:3.125, 已打印数量:3.125, 可送上限:3.125}
  const lines = [free, tag]
  const doc = (sourceNo,lines) => ({sourceNo, lines, header:{供应商:'虚构供应商'}, status:'已审核', batchFlow:true})
  const second = {...free,物料编码:'DEMO-B',物料名称:'演示原料乙',订单数量:0.5,已打印数量:0,数量:0.5,剩余数量:0.5,可送上限:0.6,金蝶未入库数量:0.5,lineKey:'DEMO-B#8'}
  const mode = ref('batch')
  const demo = window.demo = {errors:[], posts:[], open:async(kind) => {
    visible.value = false
    await nextTick()
    mode.value = kind
    await nextTick()
    visible.value = true
    await nextTick()
  }}
  const save = async payload => {
    demo.posts.push(JSON.parse(JSON.stringify(payload)))
    return {编号:'DEMO-DRAFT'}
  }
  installPanelRuntime({
    ...Object.fromEntries(PANEL_RUNTIME_METHODS.map(m => [m, () => {throw Error(m)}])),
    batchFlowLines: async () => ({lines,overRatio:0.2,batches:[]}),
    batchFlowGenerate: save,
    pushFlowLines: async () => ({targetPanel:'QC_RECV', targetName:'送料暂收单', batchFlow:true, overRatio:0.2, docs:[doc('DEMO-A',lines),doc('DEMO-B',[second])]}),
    pushFlowMerge:save,
    queryFormDataList: async () => ({list:[]}),
    errMsg: e => {demo.errors.push(e.message); return e.message},
  })
  const visible = ref(false)
  const app = createApp({render:() => mode.value==='batch'
    ? h(Batch,{modelValue:visible.value,sourcePanel:'PU_ORDER',targetPanel:'QC_RECV',sourceNo:'DEMO-A'})
    : h(Merge,{modelValue:visible.value,sourcePanel:'PU_ORDER',sourceNos:['DEMO-A','DEMO-B'],action:'生成送料暂收单',merge:true})})
  app.config.errorHandler = e => demo.errors.push(e.message)
  const router = vr.createRouter({history:vr.createMemoryHistory(),routes:[{path:'/',component:Batch}]})
  app.use(i18n).use(router).use(ElLoading).mount('#app')
  await nextTick()
  visible.value = true
})
await page.waitForFunction(() => window.demo.errors.length || document.querySelector('.bsd tr.el-table__row .el-input-number input'))
console.log(await page.evaluate(()=>({errors:demo.errors,rows:[...document.querySelectorAll('.bsd tr.el-table__row')].map(tr=>({text:tr.innerText,checkbox:tr.querySelector('.el-checkbox input')?.outerHTML,spin:tr.querySelector('.el-input-number input')?.outerHTML}))})))
console.log(await page.snapshot())
