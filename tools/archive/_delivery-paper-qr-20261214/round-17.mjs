const name = 'delivery-sheet-20261214-qr'
const task = (await listTaskSpaces()).some(s=>s.name===name) ? await useTaskSpace(name) : await createTaskSpace(name)
const page = task.page('p1')
await page.goto('http://localhost:5173/src/main.js')
// 使用真实 Vue 组件和打印通道，存储、订单接口、window.print 仅在本测试标签页内模拟。
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1500, height: 960, deviceScaleFactor: 1, mobile: false })
await page.evaluate(async () => {
  const urls = document.body.innerText.match(/\/node_modules\/\.vite\/deps\/[^"]+/g)
  document.body.replaceChildren()
  const store = new Map()
  Object.defineProperty(window, 'localStorage', { value: {
    getItem: k => store.get(k) ?? null, setItem: (k,v) => store.set(k,v)
  } })
  window.print = () => { window.printReady = true }
  const {createApp, h, ref} = await import(urls.find(u=>u.includes('/vue.js')))
  const {ElLoading} = await import(urls.find(u=>u.includes('/element-plus.js')))
  await import('/src/styles/index.css')
  const rt = await import('/src/core/panel-runtime.js')
  const fmt = await import('/src/business/print-formats.js')
  const { i18n } = await import('/src/i18n/index.js')
  // Vite 热更新会给组件依赖加时间戳。切换本测试标签实际加载的各个语言包实例。
  window.language = async locale => {
    const urls = performance.getEntriesByType('resource').map(r=>r.name).filter(s=>s.includes('/src/i18n/index.js'))
    for(const url of urls) {
      const m = await import(url)
      await m.ensureLocalePack(locale)
      m.i18n.global.locale.value = locale
    }
    await new Promise(resolve=>requestAnimationFrame(resolve))
  }
  const {default: Single} = await import('/src/core/views/PurchaseOrderPrintDialog.vue')
  const {default: Merged} = await import('/src/core/views/MergedDeliveryNoteDialog.vue')
  await window.language('zh-CN')
  const supplier = '测试供应商（华南）新材料科技有限公司'
  const docs = [1,2].map(i=>({
    单据编号: 'DEMO-20261214-0'+i, 供应商: supplier, 供应商编码: 'DEMO', 单据日期: '2026-12-14',
    detail:{items:(i===1?[1,2]:[3]).map(j=>({id:j, 行号:j, 物料编码:'DEMO-00'+j, 物料名称:'折叠棉',规格型号:['55*45*150.5','108*75*245mm','109*79*239'][j-1],数量:[2600,600,500][j-1],单位:'支'}))}
  }))
  const rows = ({orderNo,lines}) => lines.map(r=>({
    ...docs.flatMap(d=>d.detail.items).find(l=>l.id===r.采购订单行id),...r, 来源订单号:orderNo, 数量:r.打印数量
  }))
  rt.installPanelRuntime({
    ...Object.fromEntries(rt.PANEL_RUNTIME_METHODS.map(k=>[k,async()=>[]])), ...fmt, errMsg:e=>e.message,
    getFormDescriptor:async()=>({data:docs[0],detailData:docs[0].detail}),
    puPrintQuotas:async()=>({lines:[]}),
    puPrintSave:async order=>({单据编号:'MP-DEMO',打印版式:'无金额',lines:rows(order).map(({来源订单号,...item})=>item)}),
    puPrintMerge:async ({orders})=>({单据编号s:['MP-1','MP-2'],lines:orders.flatMap(rows)})
  })
  const mode=ref('')
  window.openTest=key=>{mode.value=key}
  const props = key=>({modelValue:mode.value===key,'onUpdate:modelValue':v=>{if(!v) mode.value=''}})
  const app=createApp({render:()=>h('div',[
    h(Single,{...props('single'),docNo:docs[0].单据编号,withAmount:false}),
    h(Merged,{...props('merged'),docs,supplier,supplierCode:'DEMO'})
  ])})
  app.use(ElLoading).use(i18n).mount(document.body.appendChild(document.createElement('div')))
})
await page.evaluate(()=>window.openTest('single'))
await page.waitForFunction(()=>document.body.innerText.includes('DEMO-002'))
await page.snapshot()
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
async function capture(name,clip) {
  // CDP 的截图区域使用设备独立像素。按当前标签缩放修正 CSS 坐标。
  clip = {x:clip.x*zoom,y:clip.y*zoom,width:clip.width*zoom,height:clip.height*zoom,scale:clip.scale}
  const result = await page.cdp('Page.captureScreenshot',{clip,format:'png',captureBeyondViewport:true})
  await writeFile(out(name+'.png'), Buffer.from(result.data,'base64'))
}
const out = name => fileURLToPath(new URL(name,import.meta.url))
const size = (width,height,deviceScaleFactor=1)=>page.cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor,mobile:false})
const w = await page.cdp('Browser.getWindowForTarget',{})
await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
await size(1500,960)
const zoom = await page.evaluate(()=>1500 / innerWidth)
async function measure(name,portrait=false) {
  await page.click('loc=role:button[name="确定并打印"]')
  await page.waitForFunction(()=>window.printReady && document.querySelector('.hdqr')?.naturalWidth>0)
  await page.cdp('Emulation.setEmulatedMedia',{media:'print'})
  const [width,height] = portrait ? [499,881] : [881,499]
  await size(Math.round(width*zoom),Math.round(height*zoom),2/zoom)
  const stats = await page.evaluate(()=>{
    const host=document.querySelector('#yj-print-host')
    const rect=s=>host.querySelector(s).getBoundingClientRect()
    const qr=rect('.hdqr'),box=rect('.info'),table=rect('table')
    return {paper:host.querySelector('#yj-print-paper').textContent, qr:host.querySelectorAll('img.hdqr').length,
      width:host.scrollWidth, height:host.scrollHeight,
      clear:qr.x>=box.right && qr.bottom<=table.top, data:host.querySelector('tbody').innerText}
  })
  console.log({zoom, viewport:await page.evaluate(()=>[innerWidth,innerHeight])})
  await capture(name, {x:0,y:0,width,height,scale:1})
  const pdf=await page.cdp('Page.printToPDF',{preferCSSPageSize:true,printBackground:true})
  const doc=Buffer.from(pdf.data,'base64').toString('latin1')
  const pages=(doc.match(/\/Type\s*\/Page\b/g)||[]).length
  const mm=doc.match(/\/MediaBox\s*\[([^\]]+)\]/)[1].trim().split(/\s+/).slice(2).map(n=>Math.round(n*25.4/72))
  console.log(name,stats.paper,pages,mm,stats.height,stats.clear)

  assert.deepEqual(mm,portrait ? [140,241] : [241,140])
  assert.equal(pages,1)
  assert.ok(stats.clear && stats.width<=width+2 && stats.height<=height+2 && stats.qr===1)
  await page.evaluate(()=>{window.printReady=false; window.openTest('')})
  await page.cdp('Emulation.setEmulatedMedia',{media:'screen'})
  await size(1500,960)
  await page.waitForFunction(()=>!document.querySelector('.pup,.mdn'))
}
const state=()=>page.evaluate(()=>[document.querySelector('.print-paper').innerText,document.querySelector('.print-paper input:checked')?.value,localStorage.getItem('yj.print.paper.default')])
async function openDialog(key) {
  await page.evaluate(k=>window.openTest(k),key)
  await page.waitForFunction(s=>document.body.innerText.includes(s),key==='single'?'DEMO-002':'DEMO-003')
  await page.snapshot()
  console.log(await state())
}
await page.click('.print-paper .el-select')
await page.waitForFunction(()=>[...document.querySelectorAll('[role=option]')].some(el=>el.innerText.includes('241×140')))
await page.snapshot()
await page.click('text="241×140 联单(针式机)"')
assert.equal((await state())[1],'ROLL241')
await measure('ordinary-landscape')
await openDialog('merged')
assert.equal((await state())[1],'ROLL241')
await page.waitForFunction(()=>!document.querySelector('.el-message') && !document.querySelector('.el-dialog')?.getAnimations().length)
await capture('merged-dialog',await page.evaluate(()=>{
  const {x,y,width,height}=document.querySelector('.mdn').closest('.el-dialog').getBoundingClientRect()
  return {x:x-8,y:y-8,width:width+16,height:height+16,scale:1.25}
}))
await measure('merged-landscape')
await openDialog('merged')
await page.click('text="纵向"')
await page.waitForFunction(()=>document.querySelector('.print-paper input:checked')?.value==='ROLL241P')
await measure('merged-portrait',true)
await openDialog('single')
assert.equal((await state())[1],'ROLL241P')
await measure('ordinary-portrait',true)
await openDialog('merged')
for (const [lang,labels] of [['en',['Orientation','Portrait','Landscape']],['ja',['印刷の向き','縦','横']]]) {
  await page.evaluate(lang=>window.language(lang),lang)
  const [text]=await state()
  console.log(lang,text)
  assert.ok(labels.every(t=>text.includes(t)))
}
await page.evaluate(()=>window.language('zh-CN'))
await page.snapshot()
await page.click('.print-paper .el-select')
await page.waitForFunction(()=>[...document.querySelectorAll('[role=option]')].some(el=>el.innerText==='A4' && el.offsetWidth))
await page.snapshot()
await page.click('text="A4"')
assert.equal((await state())[1],'A4')
await page.click('text="横向"')
await page.waitForFunction(()=>document.querySelector('.print-paper input:checked')?.value==='A4L')
await page.click('loc=role:button[name="确定并打印"]')
await page.waitForFunction(()=>window.printReady)
const a4=await page.cdp('Page.printToPDF',{preferCSSPageSize:true})
const box=Buffer.from(a4.data,'base64').toString('latin1').match(/\/MediaBox\s*\[([^\]]+)\]/)[1]
const mm=box.trim().split(/\s+/).slice(2).map(n=>Math.round(n*25.4/72))
console.log('A4 横向',mm)
assert.ok(Math.abs(mm[0]-297)<=1 && Math.abs(mm[1]-210)<=1)
await page.cdp('Emulation.clearDeviceMetricsOverride')
