const task = await useTaskSpace('yinjia-manual-code-20261215')
const page = task.page('p1')
await page.evaluate(()=>{
  const meta=document.createElement('meta')
  meta.name='viewport'
  meta.content='width=device-width,initial-scale=1'
  document.head.append(meta)
})
await page.snapshot()
for (const code of ['M-1','M-12']) {
  await page.fill('.mo-scanbar input', code)
  await page.press('.mo-scanbar input','Enter')
  await page.waitForFunction(code=>code==='M-1'?document.body.innerText.includes('没有可用库存'):document.querySelectorAll('.mo-batch-row').length===2,code,{timeout:5000})
  console.log(await page.evaluate(()=>({value:document.querySelector('.mo-scanbar input').value,rows:document.querySelectorAll('.mo-batch-row').length,empty:document.body.innerText.includes('没有可用库存')})))
}
const {fileURLToPath}=await import('node:url')
const w=await page.cdp('Browser.getWindowForTarget',{})
if(w?.windowId) await task.cdp('Browser.setWindowBounds',{windowId:w.windowId,bounds:{windowState:'normal'}})
await page.cdp('Emulation.setDeviceMetricsOverride',{width:414,height:896,deviceScaleFactor:1,mobile:true})
console.log(await page.screenshot({path:fileURLToPath(new URL('./enter.png',import.meta.url))}))
