const task = await useTaskSpace('mix-job-20261214')
const page = task.page('p1')
const w = await page.cdp('Browser.getWindowForTarget', {})
if (w?.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
await page.cdp('Emulation.setDeviceMetricsOverride',{width:1880,height:800,deviceScaleFactor:1,mobile:false})
await page.waitForFunction(()=>document.querySelector('.mr-sheet')?.clientWidth>1200,undefined,{timeout:4200})
const clip = await page.evaluate(()=>{
  const el=document.querySelector('.mr-paper')
  const r=el.getBoundingClientRect()
  const t=el.querySelector('.mr-sheet').getBoundingClientRect()
  const scale=window.devicePixelRatio
  return {x:Math.floor((r.x-10)*scale),y:Math.floor((r.y-10)*scale),width:Math.ceil((r.width+20)*scale),height:Math.ceil((t.bottom-r.y+25)*scale),scale:1}
})
console.log(clip)
// 只取纸面，排除登录人、侧栏和通知。
const fs=await import('node:fs/promises')
const capture=await page.cdp('Page.captureScreenshot',{format:'png',clip,captureBeyondViewport:false})
await fs.writeFile('D:/workspace/yinjia/_scratch/ego-mix-format-20261214/record-original.png',Buffer.from(capture.data,'base64'))
