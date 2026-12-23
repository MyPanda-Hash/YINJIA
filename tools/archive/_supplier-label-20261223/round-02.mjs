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
  for (const kind of ['product','location','selfmade','semi','finish','margin','driver']) {
    await page.evaluate(async ({paper,kind}) => {
      window.readyToPrint=false
      window.print=()=>{window.readyToPrint=true}
      const formats=await import('/src/business/print-formats.js')
      const {printInPage}=await import('/src/core/panel/printChannel.js')
      const {labelSize}=await import('/src/core/panel/labelPaper.js')
      const {prepareSelfmadeLabel}=await import('/src/business/selfmadeLabelPrint.js')
      const size=labelSize(paper)
      const rows=[1,2,3].map(i=>({编码:'PS-'+(i+1),订单编号:'YJ-20261217-0'+(6+i),供应商名称:'银嘉原料制备车间',数量:960,批次:'20261218-0'+i,每箱数量:960,仓库:'示例仓库',仓库编码:'CK01',仓位地址:'A区第二层',仓位编码:'TEST-0'+i}))
      if (kind==='location') await formats.printLocationCards(rows,{paper})
      else if (['product','margin','driver'].includes(kind)) {
        await formats.printProductCards(kind==='product'?rows:rows.slice(0,1),{paper})
        if (kind==='margin') {
          const s=document.createElement('style')
          s.textContent='@page{margin:8mm}'
          document.getElementById('yj-print-host').appendChild(s)
        }
      } else {
        const labels=await Promise.all(rows.map(r=>prepareSelfmadeLabel({材料名:r.编码,主批次:r.批次,物料重量:960})))
        const {selfmadeLabelHtml}=await import('/src/business/selfmadeLabel.js')
        const {semiLabelHtml}=await import('/src/business/semiLabel.js')
        const {cardHtml}=await import('/src/business/finishLabel.js')
        if(kind==='selfmade') printInPage(kind,selfmadeLabelHtml(labels,size))
        if(kind==='semi') printInPage(kind,semiLabelHtml(labels.map((l,i)=>({...l,混料单号:'M-0'+i,工单号:'WO-0'+i,批次:rows[i].批次,重量:960})),size))
        if(kind==='finish') printInPage(kind,cardHtml(labels.map(l=>({成品卡图:l.二维码图,纸宽:size.w,纸高:size.h}))))
      }
    },{paper,kind})
    await save(kind+'-'+paper,kind==='driver'?{preferCSSPageSize:false,paperWidth:80/25.4,paperHeight:60/25.4}:{})
  }
}
