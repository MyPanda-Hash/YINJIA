const task = await useTaskSpace('frame75-20261214')
const page = task.page('p1')
import { readFile, writeFile } from 'node:fs/promises'
import { semiLabelHtml, buildLabel } from '../../frontend/src/business/semiLabel.js'
import { frameLabels } from '../../frontend/src/business/frameLabel.js'
import { selfmadeLabelHtml, selfmadeLabelOf } from '../../frontend/src/business/selfmadeLabel.js'
import QRCode from '../../frontend/node_modules/qrcode/lib/index.js'
const path = name => new URL(name,import.meta.url)
const doc = {工单号:'GD-2026-12-0017',工单行号:1,混料单号:'PL2612140012',产品编码:'A-32-32',规格型号:'40.5 × 16 × 80',批次号:'20261214-01',生产日期:'2026-12-14',二维码内容:'A-32-32|20261214-01',张数:3}
const image = s => QRCode.toDataURL(s,{margin:0,width:220,errorCorrectionLevel:'M'})
const crates = frameLabels(doc,await image(doc.二维码内容))
const bag = buildLabel({重量:12.5,生产日期:doc.生产日期,批次号:'2026121391'}, {...doc,计量单位:'kg'})
bag.二维码图 = await image(bag.二维码内容)
const self=selfmadeLabelOf({材料名:'TEST-A',主批次:'260000000000',总数量:175})
self.二维码图=await image(self.二维码内容)
const panel = new URL('../../frontend/src/core/panel/',import.meta.url)
const profile=await readFile(new URL('printProfile.js',panel),'utf8')
const channel=await readFile(new URL('printChannel.js',panel),'utf8')
await page.goto('about:blank')
const w=await page.cdp('Browser.getWindowForTarget',{})
await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
await page.cdp('Emulation.setEmulatedMedia',{media:'print'})
for (const [name,html,n] of [
 ['frame',semiLabelHtml(crates.slice(0,1)),1],
 ['three',semiLabelHtml(crates),3],
 ['mixed',semiLabelHtml([bag]),1],
 ['long',semiLabelHtml([{...bag,物料规格:'超长规格测试 40.5 × 16 × 80 mm / 复合阻垢抑菌炭棒滤芯'.repeat(3)}]),1],
 ['selfmade',selfmadeLabelHtml([self]),1],
]){
  const metrics=await page.evaluate(async({profile,channel,html})=>{
    window.dispatchEvent(new Event('afterprint'))
    const url=s=>URL.createObjectURL(new Blob([s],{type:'text/javascript'}))
    const {printInPage}=await import(url(channel.replace('./printProfile.js',url(profile))))
    const printed=new Promise(done=>{window.print=done})
    if(!printInPage('MES',html))throw Error('print failed')
    await printed
    return [...document.querySelectorAll('#yj-print-host .lbl')].map(l=>{
      const b=l.getBoundingClientRect(),rows=[...l.querySelectorAll('.row')].map(r=>r.getBoundingClientRect())
      const qr=l.querySelector('img').getBoundingClientRect()
      return {width:b.width,height:b.height, gap:qr.top-rows.at(-1).bottom, qr:qr.width,
        overlap:rows.some((r,i)=>i && r.top<rows[i-1].bottom),overflow:l.scrollWidth>l.clientWidth+1 || Math.abs(rows.at(-1).bottom-l.querySelector('.rows').getBoundingClientRect().bottom)>1}
    })
  },{profile,channel,html})
  console.log(name,metrics)
  const {data}=await page.cdp('Page.printToPDF',{preferCSSPageSize:true,displayHeaderFooter:false,printBackground:true,scale:1,
    paperWidth:75/25.4,paperHeight:100/25.4,marginTop:0,marginBottom:0,marginLeft:0,marginRight:0})
  await writeFile(path(name+'.pdf'),Buffer.from(data,'base64'))
  if(metrics.length!==n||metrics.some(m=>m.gap<0||m.overlap||m.overflow))throw Error(name)
}
