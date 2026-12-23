const task = await useTaskSpace('label-preference-20261223-1225')
const page = task.page('p1')
const {probe}=await import('./probe.mjs')
const {check,viewport}=await probe(page,task)
const fs=await import('node:fs/promises')
await page.evaluate(()=>{ window.print=()=>{window.ready=true} })
async function pdf(name){
  await page.waitForFunction(()=>window.ready)
  const {data}=await page.cdp('Page.printToPDF',{preferCSSPageSize:true,printBackground:true})
  await fs.writeFile(new URL(name+'.pdf',import.meta.url),Buffer.from(data,'base64'))
  await page.evaluate(()=>{window.ready=false;window.dispatchEvent(new Event('afterprint'))})
}
for(const paper of ['A4','100x75','75x100']){
  if(paper!=='A4')await page.click('text="'+paper.replace('x',' × ')+' mm"')
  await page.click('loc=role:button[name="打印"]')
  await pdf('barcode-'+paper)
}
await page.evaluate(()=>window.example.unmount())
for(const kind of ['selfmade','product','location'])for(const paper of ['default','100x75']){
  await page.evaluate(async ({kind,paper})=>{
    const fmt=await import('/src/business/print-formats.js')
    const rows=[1,2,3].map(i=>({编码:'TEST-'+i,供应商名称:'测试标签',订单编号:'TEST-0'+i,数量:10,批次:'TEST-01',仓库编码:'T',仓位编码:'TEST-'+i}))
    const opts=paper==='default'?undefined:{paper}
    if(kind==='product')await fmt.printProductCards(rows,opts)
    if(kind==='location')await fmt.printLocationCards(rows,opts)
    if(kind==='selfmade'){
      const {prepareSelfmadeLabel}=await import('/src/business/selfmadeLabelPrint.js')
      const {selfmadeLabelHtml}=await import('/src/business/selfmadeLabel.js')
      const {printInPage}=await import('/src/core/panel/printChannel.js')
      const labels=await Promise.all(rows.map(r=>prepareSelfmadeLabel({材料名:r.编码,主批次:r.批次,物料重量:10})))
      printInPage(kind,selfmadeLabelHtml(labels,opts?{w:100,h:75}:undefined))
    }
  },{kind,paper})
  await pdf(kind+'-'+paper)
}
console.log('PDFs ready')
