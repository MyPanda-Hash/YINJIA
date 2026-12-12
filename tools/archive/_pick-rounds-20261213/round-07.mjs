const task = await useTaskSpace('pick-main-material-20261104')
const page=task.page('p1')
if (!await page.evaluate(()=>location.hostname==='localhost' && location.hash.endsWith('id=3013') && document.querySelector('.mp')?.innerText.includes('GD-2026-12-0017') && document.querySelector('.mp')?.innerText.includes('LL-2026-12-0010'))) throw Error('Unexpected test ledger')
console.log(await page.evaluate(()=>[...document.querySelectorAll('.mp button')].map(b=>[b.textContent.trim(),b.disabled])))
await page.press('.mp input[placeholder="扫物料码或输入物料编码"]','Enter')
await page.waitForTimeout(900)
console.log(await page.evaluate(()=>[document.querySelectorAll('.mp-qty input').length,document.querySelector('.mp-qty input')?.value,document.querySelector('.mp-qty input')?.outerHTML.slice(0,125),document.querySelector('.mp-batches')?.innerText.slice(0,95)]))
async function shot(file) {
 const w=await page.cdp('Browser.getWindowForTarget',{})
 await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
 await page.waitForTimeout(500)
 await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-pick-20261212-2235/'+file+'.png'})
}
await shot('suggested')
