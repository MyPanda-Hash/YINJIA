const task = await useTaskSpace('selfmade-print-20261216-01')
const page = task.page('p1')
async function snap(name) {
  const {windowId}=await page.cdp('Browser.getWindowForTarget',{})
  await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}})
  const {fileURLToPath}=await import('node:url')
  await page.screenshot({path:fileURLToPath(new URL(name+'.png',import.meta.url))})
}
for(const locale of ['en','ja','zh-CN']){
  console.log(await page.evaluate(async l=>{
    const url=performance.getEntriesByType('resource').find(r=>r.name.includes('/src/i18n/index.js')).name
    const {ensureLocalePack,i18n}=await import(url)
    await ensureLocalePack(l)
    i18n.global.locale.value=l
    await new Promise(resolve=>requestAnimationFrame(resolve))
    return document.querySelector('.sm-print-dialog').innerText
  },locale))
  await snap('final-'+locale)
}
await page.click('loc=role:button[name="关闭"]')
await page.waitForSelector('.sm-weight input',{state:'detached'})
async function capture(name){
  const fs = await import('node:fs/promises')
  const {data}=await page.cdp('Page.printToPDF',{preferCSSPageSize:true,printBackground:true,displayHeaderFooter:false,marginLeft:0,marginTop:0,marginRight:0,marginBottom:0})
  const raw=Buffer.from(data,'base64')
  console.log(name,raw.toString('latin1').match(/\/MediaBox\s*\[[^\]]+\]/g))
  await fs.writeFile(new URL(name+'.pdf',import.meta.url),raw)
}
for(const portrait of [false,true]){
  await page.evaluate(()=>{ window.readyForPdf=false; window.print=()=>{window.readyForPdf=true} })
  await page.evaluate(async portrait=>{
    const moduleFor=path=>import(performance.getEntriesByType('resource').find(r=>r.name.includes('/src/'+path+'.js')).name)
    const {prepareSelfmadeLabel}=await moduleFor('business/selfmadeLabelPrint')
    const {selfmadeLabelHtml,PORTRAIT_SIZE}=await moduleFor('business/selfmadeLabel')
    const {printInPage}=await moduleFor('core/panel/printChannel')
    const labels=await Promise.all([
      {材料名:'BK1-D/10',主批次:'261216',物料重量:'25.5'},
      {材料名:'料'.repeat(100),主批次:'批'.repeat(60),物料重量:'99999999999999.9999'},
      {材料名:'Z-HP-C',主批次:'260920',物料重量:'5.125'},
    ].map(prepareSelfmadeLabel))
    printInPage('test',selfmadeLabelHtml(labels,portrait?PORTRAIT_SIZE:undefined))
  },portrait)
  await page.waitForFunction(()=>window.readyForPdf)
  console.log(await page.evaluate(()=>[...document.querySelectorAll('.sm-label')].map(card=>{
    const r=card.getBoundingClientRect()
    return [...card.querySelectorAll('.sm-value,img')].every(c=>{const b=c.getBoundingClientRect();return b.bottom<r.bottom&&b.top>r.top&&b.right<r.right})
  })))
  await capture(portrait?'multi-75x100':'multi-100x75')
  await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')))
}
