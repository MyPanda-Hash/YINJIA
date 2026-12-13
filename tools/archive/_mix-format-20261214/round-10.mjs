const task = await useTaskSpace('mix-job-20261214')
const page = task.page('p1')
const w = await page.cdp('Browser.getWindowForTarget', {})
if (w?.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
// 仅检查测试账套的实际出纸层。拦住计数请求，不唤起系统打印机。
if (!await page.evaluate(()=>document.body.innerText.includes('测试库') && document.querySelector('.mr-paper')?.innerText.includes('PL2610210002'))) throw Error('Expected test record')
await page.cdp('Network.enable', {})
await page.cdp('Network.setBlockedURLs', {urls:['*px/mix/printed*']})
await page.evaluate(()=>{
  window.originalPrint = window.print
  window.print = ()=> { window.mixPrintReady = true }
})
try {
  const snapshot=await page.snapshot()
  if (!snapshot.includes('A4 横向打印当前这张纸')) throw Error('Expected print action')
  await page.click('css=.mr-controls button[title="A4 横向打印当前这张纸"]')
  await page.waitForFunction(()=>window.mixPrintReady && !!document.querySelector('#yj-print-host .card table'), undefined, {timeout:5000})
  await page.cdp('Emulation.setEmulatedMedia',{media:'print'})
  await page.cdp('Emulation.setDeviceMetricsOverride',{width:1063,height:733,deviceScaleFactor:1.5,mobile:false})
  const printed=await page.evaluate(()=>{
    const card=document.querySelector('#yj-print-host .card')
    const tb=card.querySelector('table')
    return {caption:card.querySelector('.cap').innerText, headers:Array.from(tb.querySelectorAll('th'),c=>c.innerText), rows:tb.tBodies[0].rows.length,
      merged:tb.querySelectorAll('td[rowspan="5"]').length,ratio:tb.tBodies[0].rows[0].cells[6].innerText,
      horizontal:document.querySelector('#yj-print-host style').textContent.includes('size:A4 landscape'),extra:tb.querySelectorAll('br').length}
  })
  console.log(printed)
  if (!printed.horizontal || printed.headers.length!==17 || printed.headers[6]!=='添加比例' || printed.rows!==5 || printed.merged!==11 || printed.ratio!=='20.00%' || printed.extra || /HL|PL/.test(printed.caption)) throw Error('Unexpected printout')
  await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-mix-format-20261214/print.png'})
} finally {
  await page.evaluate(()=>{window.print=window.originalPrint;window.dispatchEvent(new Event('afterprint'))})
  await page.cdp('Emulation.setEmulatedMedia',{media:''})
  await page.cdp('Network.setBlockedURLs',{urls:[]})
  await page.cdp('Network.disable',{})
}
console.log((await page.snapshot()).split('\n').filter(line=>line.includes('打印次数')))
