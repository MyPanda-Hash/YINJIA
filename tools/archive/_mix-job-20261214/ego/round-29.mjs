const task = await useTaskSpace('mix-job-20261214')
const page = task.page('p1')
const w = await page.cdp('Browser.getWindowForTarget', {})
if (w?.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
await page.cdp('Emulation.setDeviceMetricsOverride', {width:1536,height:922,deviceScaleFactor:1,mobile:false})
await page.goto('http://127.0.0.1:18091/#/panelx/list/WO_MIXING_LIST')
await page.waitForSelector('css=.mr-doc',{timeout:5500})
await page.fill('css=.mr-page input[placeholder^="主单号"]','HL6')
await page.press('css=.mr-page input[placeholder^="主单号"]','Enter')
await page.waitForFunction(()=>document.querySelectorAll('.mr-doc').length===3,null,{timeout:4800})
await page.evaluate(()=>[...document.querySelectorAll('.mr-doc')].find(el=>el.innerText.includes('PL2612140002')).click())
await page.waitForFunction(()=>document.querySelector('.mr-sheet tbody td')?.innerText==='2',null,{timeout:4800})
console.log(await page.evaluate(()=>[...document.querySelectorAll('.mr-doc')].map(d=>d.innerText.split('\n').slice(-2))))
console.log(await page.evaluate(()=>({total:document.querySelectorAll('.mr-doc').length,keyword:document.querySelector('.mr-page input')?.value,nav:document.querySelector('.mr-pots')?.innerText,cols:document.querySelectorAll('.mr-sheet th').length,row:document.querySelector('.mr-sheet tbody tr')?.innerText,weights:document.querySelector('.mr-weights')?.innerText,overflow:document.documentElement.scrollWidth-innerWidth})))
await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-mix-job-20261214/pc-second-final.png'})
// 截取测试单的真实打印 DOM，阻止发送至物理打印机。
await page.evaluate(()=>{
 const button=[...document.querySelectorAll('.mr-controls button')].find(b=>b.innerText.includes('打印'))
 if(!button || !document.querySelector('.mr-pots')?.innerText.includes('PL261214'))throw Error('Expected QA preview')
 const prev=window.print
 window.print=()=>{
  const sheet=[...document.querySelectorAll('.card')].find(el=>el.querySelector('.cap .code'))
  window.mixPrintCheck={caption:sheet?.querySelector('.cap')?.textContent,cols:sheet?.querySelectorAll('th').length,rows:sheet?.querySelectorAll('tbody tr').length,line:sheet?.querySelector('tbody tr')?.innerText}
  window.print=prev
  window.dispatchEvent(new Event('afterprint'))
 }
 button.click()
})
await page.waitForFunction(()=>!!window.mixPrintCheck,null,{timeout:4500})
console.log(await page.evaluate(()=>window.mixPrintCheck))
await page.evaluate(()=>document.querySelector('.mr-pots button').click())
await page.waitForFunction(()=>document.querySelector('.mr-sheet tbody td')?.innerText==='1',null,{timeout:3600})
await page.evaluate(()=>document.querySelector('.mr-weights summary').click())
console.log(await page.evaluate(()=>({total:document.querySelectorAll('.mr-doc').length,keyword:document.querySelector('.mr-page input')?.value,nav:document.querySelector('.mr-pots')?.innerText,cols:document.querySelectorAll('.mr-sheet th').length,row:document.querySelector('.mr-sheet tbody tr')?.innerText,weights:document.querySelector('.mr-weights')?.innerText,overflow:document.documentElement.scrollWidth-innerWidth})))
await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-mix-job-20261214/pc-first-final.png'})
