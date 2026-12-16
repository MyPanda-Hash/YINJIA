const task = await useTaskSpace('selfmade-print-20261216-01')
const page = task.page('p1')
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
await page.cdp('Emulation.clearDeviceMetricsOverride',{})
console.log((await page.snapshot({scope:'full_page'})).split('\n').filter(x=>x.includes("打印二维码")).length)
for (const i of [0,1]) {
  await page.click('text=打印二维码 >> nth='+i)
  await page.waitForSelector('.sm-print-dialog')
  console.log(await page.evaluate(()=>[document.querySelector('.sm-weight input').value,document.querySelector('.sm-print-dialog .el-button--primary').disabled]))
  await page.fill('.sm-weight input',i===0?'12.5':'48.26')
  await page.waitForSelector('.sm-preview img')
  await printCard('query-'+i)
  await page.click('loc=role:button[name="关闭"]')
  await page.waitForSelector('.sm-print-dialog',{state:'hidden'})
}
console.log((await page.snapshot()).slice(0,650))
