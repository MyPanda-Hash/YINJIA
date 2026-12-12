const task = await useTaskSpace("工单物料表电脑打印验证-20261212")
const page = task.page("p1")
const out=(await import('node:url')).fileURLToPath(new URL('../../../_scratch/ego-bompc-replay/',import.meta.url))
await (await import('node:fs/promises')).mkdir(out,{recursive:true})
async function screen(name) {
 const {windowId}=await page.cdp('Browser.getWindowForTarget',{})
 await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}})
 // 隐去弹窗以外的业务资料。
 await page.evaluate(()=>{ const css=document.createElement('style');css.id='evidence-css';css.textContent='#app {visibility:hidden!important}';document.head.appendChild(css) })
 try {await page.screenshot({path:out+name+'.png'})}
 finally {await page.evaluate(()=>document.getElementById('evidence-css').remove())}
}
async function pdf(name,long=false){
 await page.evaluate(()=>{window.print=()=>{window.printTriggered=true};window.printTriggered=false})
 await page.click('loc=role:button[name="打印"]')
 await page.waitForFunction(()=>window.printTriggered||document.querySelector('.bom-preview .notice'))
 const info=await page.evaluate((long)=>{
  const root=document.querySelector('#yj-print-host')
  if(!root) return {error:document.querySelector('.bom-preview .notice')?.textContent}
  const same=root.querySelector('.wbs').innerHTML===document.querySelector('.bom-preview .wbs').innerHTML
  const body=root.querySelector('tbody')
  if(long){
    const tr=body.rows[0].cloneNode(true)
    body.replaceChildren()
    for(let i=1;i<=80;i++){
      const row=tr.cloneNode(true)
      row.cells[0].textContent=i
      row.cells[1].textContent='BOM'+String(i).padStart(3,'0')
      row.cells[3].textContent='长规格换行验证'.repeat(5)
      body.append(row)
    }
  }
  return {same,count:body.rows.length,title:root.querySelector('.wbs-t').textContent}
 },long)
 console.log(info)
 if(!info.same)throw Error('Preview mismatch')
 const {data}=await page.cdp('Page.printToPDF',{preferCSSPageSize:true,printBackground:true})
 await (await import("node:fs/promises")).writeFile(out+name+'.pdf',Buffer.from(data,'base64'))
 await page.evaluate(()=>{window.dispatchEvent(new Event('afterprint'))})
}
await screen('dialog-asm')
await pdf('dialog-asm')
await page.click('loc=role:tab[name="混料物料表"]')
await page.waitForFunction(()=>document.querySelector('.wbs-t')?.innerText==='混料物料表')
await screen('dialog-mix')
await pdf('dialog-mix')
console.log(await page.evaluate(()=>[document.querySelector('.bom-preview .wbs-t').innerText,document.querySelector('.bom-preview footer button:last-child').disabled]))
