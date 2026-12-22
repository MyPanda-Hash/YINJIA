const name = 'pu-split-offline-20261221'
const space = (await listTaskSpaces()).find(s => s.name===name)
const task = !space ? await createTaskSpace(name)
  : space.ownership === 'user' ? await claimTaskSpace(name)
  : space.ownership === 'agentDelegatedToUser' ? await takeOverTaskSpace(name) : await useTaskSpace(name)
const page = task.page('p1')
// 本地 Vite 只提供前端资源。禁止请求业务 API，两个弹窗用内存中的同一组样例。
await page.cdp('Network.enable')
await page.cdp('Network.setBlockedURLs', { urls: ['*/api/*'] })
await page.goto('http://localhost:5173/src/styles/index.css?direct')
const w = await page.cdp('Browser.getWindowForTarget', {})
await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
await page.cdp('Emulation.setDeviceMetricsOverride', {width: 1920, height: 850, deviceScaleFactor: 1, mobile: false})
await page.evaluate(async () => {
  if (location.origin !== 'http://localhost:5173') throw Error('仅供本机演示')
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
  const common = {行号:1, 物料编码:'MOCK-PART', 物料名称:'演示零件', 计量单位:'件', 小数位数:0, 订单数量:1000, 已送数量:0, 已退回数量:0, 金蝶未入库数量:1000, 已完成:false}
  const free = {...common, rowKind:'order', lineKey:'DEMO-A#7', 批次号:'NEW-BATCH', 数量:50, 剩余数量:50, 已打印数量:950, 可送上限:550}
  const printed = (qty,id) => ({...common, rowKind:'printed', lineKey:'DEMO-A#7@'+id, 批次号:'SAMPLE-'+id, 数量:qty, 剩余数量:qty, 已打印数量:qty, 可送上限:qty})
  const lines = [free, printed(650,1), printed(300,2)]
  const doc = (sourceNo,lines) => ({sourceNo, lines, header:{供应商:'虚构供应商'}, status:'已审核', batchFlow:true})
  const second = {...free, 物料编码:'MOCK-B', 物料名称:'演示配件', 订单数量:100, 已打印数量:0, 数量:100, 剩余数量:100, 可送上限:150, 金蝶未入库数量:100, lineKey:'DEMO-B#8'}
  const mode = ref('batch')
  const demo = window.demo = {errors:[], merge:async () => {
    visible.value = false
    mode.value = 'merge'
    await nextTick()
    visible.value = true
  }, lang: async l => {await ensureLocalePack(l); i18n.global.locale.value=l}}
  installPanelRuntime({
    ...Object.fromEntries(PANEL_RUNTIME_METHODS.map(m => [m, () => {throw Error(m)}])),
    batchFlowLines: async () => ({lines,overRatio:0.5,batches:[]}),
    batchFlowSaveOverRatio: async value => ({overRatio:value}),
    pushFlowLines: async () => ({targetPanel:'QC_RECV', targetName:'送料暂收单', batchFlow:true, overRatio:0.2, docs:[doc('DEMO-A',[{...free,可送上限:250},...lines.slice(1)]),doc('DEMO-B',[{...second,可送上限:120}])]}),
    pushFlowMerge: async payload => {
      demo.submitted = payload
      return {编号:'DEMO-MERGED'}
    },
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
await page.waitForFunction(() => window.demo.errors.length || document.querySelector('.bsd-group-toggle'))

console.log(await page.evaluate(()=>document.querySelector('.bsd tr.el-table__row .el-input-number input')?.outerHTML))
console.log((await page.snapshot()).split('\n').filter(s=>s.includes('spinbutton')).slice(0,5))
