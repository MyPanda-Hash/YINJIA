const task = await useTaskSpace('frame-label-20261214')
const page = task.page('p1')
const w = await page.cdp('Browser.getWindowForTarget', {})
await task.cdp('Browser.setWindowBounds', {windowId:w.windowId,bounds:{windowState:'normal'}})
await page.cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true})
const shot=async name=>{const w = await page.cdp('Browser.getWindowForTarget', {})
await task.cdp('Browser.setWindowBounds', {windowId:w.windowId,bounds:{windowState:'normal'}})
await page.cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true})
await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-frame-20261214/'+name+'.png'})}
for (const locale of ['en','ja','zh-CN']) {
  await page.evaluate(l=>localStorage.setItem('mes_locale', l),locale)
  await page.goto('http://127.0.0.1:8096/assets/frame-preview.html?mobile=1&lang='+locale+'#/panelx/list/MOBILE_FRAME_LABEL')
  await page.waitForFunction(()=>document.querySelector('.frame-page article'))
  await shot('final-'+locale)
  console.log(await page.evaluate(()=>[innerWidth,document.documentElement.scrollWidth,document.querySelector('.frame-page').innerText.slice(0,320)]))
}
console.log((await page.snapshot()).slice(0,1150))
