const task = await useTaskSpace('selfmade-print-20261216-01')
const page = task.page('p1')
async function snap(name) {
  const {windowId}=await page.cdp('Browser.getWindowForTarget',{})
  await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}})
  const {fileURLToPath}=await import('node:url')
  await page.screenshot({path:fileURLToPath(new URL(name+'.png',import.meta.url))})
}
async function capture(name){
  const fs = await import('node:fs/promises')
  const {data}=await page.cdp('Page.printToPDF',{preferCSSPageSize:true,printBackground:true,displayHeaderFooter:false,marginLeft:0,marginTop:0,marginRight:0,marginBottom:0})
  const raw=Buffer.from(data,'base64')
  console.log(name,raw.toString('latin1').match(/\/MediaBox\s*\[[^\]]+\]/g))
  await fs.writeFile(new URL(name+'.pdf',import.meta.url),raw)
}
async function printCard(name){
  await page.evaluate(()=>{ window.readyForPdf=false; window.print=()=>{window.readyForPdf=true} })
  await page.click('.sm-print-dialog .el-button--primary')
  await page.waitForFunction(()=>window.readyForPdf)
  console.log(await page.evaluate(()=>{
    const host=document.querySelector('#yj-print-host')
    return [host.innerText,host.querySelector('style').textContent.slice(0,65),host.querySelector('img').src===document.querySelector('.sm-preview img').src]
  }))
  await capture(name)
  await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')))
}
for(const v of ['0','-5','1.23456','oops','25.5000']){
 await page.fill('input[placeholder="如 25.5"]',v)
 if(v==='25.5000') await page.waitForSelector('.sm-preview img')
 console.log(await page.evaluate(()=>[document.querySelector('.sm-weight input').value,document.querySelector('.sm-code')?.textContent,document.querySelector('.sm-print-dialog .el-button--primary').disabled]))
}
await snap('dialog')
await printCard('entry-100x75')
await page.click('text="75 × 100 mm"')
await printCard('entry-75x100')
await page.click('loc=role:button[name="关闭"]')
await page.waitForSelector('.sm-print-dialog',{state:'hidden'})
await page.goto('http://localhost:5173/#/rd/selfmadeQuery')
await page.waitForSelector('.smq-page')
console.log((await page.snapshot({scope:'full_page'})).slice(-750))
