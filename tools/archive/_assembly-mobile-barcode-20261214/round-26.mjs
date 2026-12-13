const task=await useTaskSpace('YINJIA 手机组装与成品标签 1214')
const page=task.page('p1')
const shot=async name=>{const w=await page.cdp('Browser.getWindowForTarget',{});if(w?.windowId)await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}});await page.screenshot({path:decodeURIComponent(new URL(name+'.png',import.meta.url).pathname.slice(1))})}
if(!(await page.url()).startsWith('http://localhost:5173/#/panelx/list/BARCODE_FIN')||!(await page.snapshot()).includes('YINJIA-MES·测试库'))throw new Error('只验证本机测试库组件')
console.log(await page.evaluate(async()=>{
  const url=performance.getEntriesByType('resource').map(x=>x.name).find(x=>/\/deps\/vue\.js(\?|$)/.test(x))
  if(!url||new URL(url).origin!==location.origin)throw new Error('缺少 Vue 运行库')
  const {createApp,reactive,h,ref,nextTick}=await import(url)
  const {default:Dialog}=await import('/src/core/views/QrLabelDialog.vue')
  const {barcodeLabelsOf}=await import('/src/core/panel/barcodeLabel.js')
  const mock=[{产品编码:'TEST-FG',码内容:'TEST-FG|20261214',批号:'20261214',产品名称:'组装样品（模拟）',实收数量:100,计量单位:'支',仓库名称:'成品仓',单据编号:'TEST-001',单据日期:'2026-12-14'}]
  const labels=reactive(barcodeLabelsOf('BARCODE_FIN',mock))
  const show=ref(false)
  const box=document.createElement('div')
  box.id='local-qr-test'
  const css=document.createElement('style')
  css.textContent='#app{visibility:hidden!important} .qr-label-dlg .el-button{pointer-events:none!important}'
  box.append(css)
  const target=document.createElement('div')
  box.append(target)
  document.body.append(box)
  const app=createApp({render:()=>h(Dialog,{modelValue:show.value,labels,title:'成品仓条码标签',tip:'二维码 = 码内容(编码|批号,一批一码);勾选一行出一张标签,可多选'})})
  app.mount(target)
  window.closeSample=()=>{app.unmount();box.remove();delete window.closeSample}
  await nextTick()
  show.value=true
  return [labels[0].qrText,labels[0].qty]
}))
await page.waitForFunction(()=>document.querySelector('.qr-label-img')?.naturalWidth>0,undefined,{timeout:4000})
console.log(await page.evaluate(()=>[document.querySelector('.qr-label-dlg').innerText.slice(0,180),document.querySelector('.qr-label-img')?.naturalWidth]))
await shot('finish-sample')
await page.evaluate(()=>window.closeSample?.())
