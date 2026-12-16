const task=await useTaskSpace('selfmade-delete-20261216-1315')
const page=task.page('p1')
const fs=await import('node:fs/promises')
for(const type of ['product','location','semi']) for(const paper of ['100x75','75x100']){
 await page.evaluate(async({type,paper})=>{
   window.printed=false;window.print=()=>window.printed=true
   const formats=await import('/src/business/print-formats.js')
   const rows=[1,2,3].map(i=>({编码:'CB-00'+i,订单编号:'PO-20261216-00'+i,规格:'44.1*28.7*215.5',数量:i*25,批次:'261216-0'+i,每箱数量:i*25,生产日期:'2026-12-16',供应商名称:i===2?'深圳市材料技术开发有限公司惠州分公司第一事业部新材料供应中心':'示例材料厂',仓库:'示例仓',仓位编码:'KW-00'+i,仓库编码:'CK01',仓位地址:'A区3排2层'}))
   if(type==='location') await formats.printLocationCards(rows,{paper})
   if(type==='product') await formats.printProductCards(rows,{paper})
   if(type==='semi'){
    const {semiLabelHtml}=await import('/src/business/semiLabel.js')
    const {printInPage}=await import('/src/core/panel/printChannel.js')
    const {labelSize}=await import('/src/core/panel/labelPaper.js')
    const {prepareSelfmadeLabel}=await import('/src/business/selfmadeLabelPrint.js')
    const labels=await Promise.all(rows.map(async r=>({...r,混料单号:'ML-1',工单号:'WO-2',重量:r.数量,物料编码:r.编码,物料规格:r.规格,二维码图:(await prepareSelfmadeLabel({材料名:r.编码,主批次:r.批次,物料重量:r.数量})).二维码图})))
    printInPage('布局测试',semiLabelHtml(labels,labelSize(paper)))
   }
 },{type,paper})
 await page.waitForFunction(()=>window.printed)
 console.log(type,paper,await page.evaluate(()=>[...document.querySelectorAll('#yj-print-host .card,#yj-print-host .lbl')].map(el=>[el.clientHeight,el.scrollHeight,el.clientWidth,el.scrollWidth])))
 const pdf=await page.cdp('Page.printToPDF',{preferCSSPageSize:true,printBackground:true,displayHeaderFooter:false})
 await fs.writeFile(new URL(type+'-'+paper+'.pdf',import.meta.url),Buffer.from(pdf.data,'base64'))
 await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')))
}
