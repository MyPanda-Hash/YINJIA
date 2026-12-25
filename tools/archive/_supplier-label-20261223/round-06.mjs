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
  await page.click('text='+paper.replace('x',' × ')+' mm')
  console.log(await page.evaluate(()=>document.querySelector('.qr-label-dlg .is-active input')?.value))
  await page.click('loc=role:button[name="打印"]')
  await save('barcode-'+paper)
}
await page.evaluate(()=>window.sample.unmount())
