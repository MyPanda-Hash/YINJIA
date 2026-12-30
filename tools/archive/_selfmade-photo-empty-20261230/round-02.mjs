const task = await useTaskSpace(EGO_CLOUD_TASK_SPACE_NAME)
const page = task.page('p1')
const win = await page.cdp('Browser.getWindowForTarget', {})
await task.cdp('Browser.setWindowBounds',{windowId:win.windowId,bounds:{windowState:'normal'}})
await page.cdp('Emulation.setDeviceMetricsOverride',{width:1200,height:1620,deviceScaleFactor:1,mobile:false})
await page.waitForSelector('.sm-doc-no',{timeout:10000})
await page.evaluate(()=>document.querySelector('.sm-card-done .sm-group.collapsed')?.click())
await page.waitForFunction(()=>document.querySelectorAll('.sm-doc-no').length===Number(document.querySelector('.sm-sec-num')?.textContent),undefined,{timeout:8000})
const result = await page.evaluate(()=>{
  window.scrollTo(0,0)
  const rows = [...document.querySelectorAll('.sm-card-group .sm-doc')]
  if(!rows.length || rows.some(r=>r.querySelector('.sm-doc-tip'))) throw Error('列表为空或仍有空单')
  const style=document.createElement('style')
  style.textContent='.sm-doc-no,.sm-doc-name,.sm-doc-batch,.sm-doc-l3 span:last-child{color:transparent!important;background:#d9dde2!important;border-radius:3px!important}.sm-doc-l3 span:last-child *{visibility:hidden!important}'
  document.head.appendChild(style)
  const a=document.querySelector('.sm-sec-num').closest('section').getBoundingClientRect()
  const b=document.querySelector('.sm-card-group:last-of-type')?.getBoundingClientRect() || document.querySelector('.sm-card-done').getBoundingClientRect()
  return {total:rows.length,clip:{x:Math.floor(a.x),y:Math.floor(a.y),width:Math.ceil(a.width),height:Math.ceil(b.bottom-a.y)}}
})
console.log(result)
await page.screenshot({path:EGO_BROWSER_OUTPUT_DIR+'/photo-list.png',clip:result.clip})
await page.cdp('Emulation.clearDeviceMetricsOverride')
