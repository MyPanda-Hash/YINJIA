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

for(const paper of ['75x100','100x75']){
  for(const type of ['supplier','reference']){
    await page.evaluate(async({paper,type})=>{
      window.print=()=>{window.readyToPrint=true}
      if(type==='reference'){
        const {prepareSelfmadeLabel,printSelfmadeLabel}=await import('/src/business/selfmadeLabelPrint.js')
        const {labelSize}=await import('/src/core/panel/labelPaper.js')
        const sample=await prepareSelfmadeLabel({材料名:'TEST-2',主批次:'TEST-01',物料重量:960})
        printSelfmadeLabel(sample,{size:labelSize(paper),translate:x=>x})
      }else{
        const {printProductCards}=await import('/src/business/print-formats.js')
        await printProductCards([{订单编号:'TEST-20261223-01',供应商名称:'打印测试（请勿入库）',编码:'TEST-2',批次:'TEST-01',数量:960,每箱数量:960}],{paper})
      }
    },{type,paper})
    await save(type+'-'+paper)
  }
}
