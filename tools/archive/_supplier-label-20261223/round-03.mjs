const task = await useTaskSpace('supplier-label-20261223-1205')
const page = task.page('p1')
const fs = await import('node:fs/promises')
async function save(name, options = {}) {
  await page.waitForFunction(() => window.readyToPrint)
  const pdf = await page.cdp('Page.printToPDF', {preferCSSPageSize:true,printBackground:true,displayHeaderFooter:true,...options})
  await fs.writeFile(new URL(name+'.pdf',import.meta.url), Buffer.from(pdf.data,'base64'))
  console.log(name, pdf.data.length)
  await page.evaluate(() => {window.dispatchEvent(new Event('afterprint')); window.readyToPrint=false})
}

for (const paper of ['75x100','100x75']) {
  await page.evaluate(async paper=>{
    const {printProductCards}=await import('/src/business/print-formats.js')
    await printProductCards([{编码:'PS-2',订单编号:'YJ-20261217-07',供应商名称:'银嘉原料制备车间',数量:960,批次:'20261218-01',每箱数量:960}],{paper})
    const s=document.createElement('style')
    s.textContent='@page{margin:12mm}'
    document.getElementById('yj-print-host').appendChild(s)
  },paper)
  await save('footer-'+paper,{scale:0.65,footerTemplate:'<div style="font-size:7px;width:100%;padding:0 12px"><span class="url"></span><span style="float:right"><span class="pageNumber"></span>/<span class="totalPages"></span></span></div>',headerTemplate:'<span></span>'})
}
await page.evaluate(async () => {
  const lib=performance.getEntriesByType('resource').map(e=>e.name).find(n=>/deps\/vue\.js/.test(n))
  const {createApp,h,ref}=await import(lib)
  const {default:Dialog}=await import('/src/core/views/QrLabelDialog.vue')
  const labels=[1,2,3].map(i=>({code:'PS-'+(i+1),lot:'B-00'+i,name:'样例物料',qty:960,unit:'kg',doc:'PO-00'+i,warehouse:'原料仓',supplier:'示例材料厂'}))
  const active=ref(false)
  window.sample=createApp({render:()=>h(Dialog,{modelValue:active.value,labels})})
  window.sample.mount(document.body.appendChild(document.createElement('div')))
  active.value=true
})
await page.waitForFunction(()=>document.querySelectorAll('.qr-label-dlg .qr-label-img').length===3)
console.log((await page.snapshot()).slice(-700))
