const task = await useTaskSpace("mix-substitution-20261216-01")
const page = task.page('p1')
const root = decodeURIComponent(new URL('.',import.meta.url).pathname).replace(/^\/(?=[A-Z]:)/i,'')
const shot = async filename => {
  const {windowId} = await page.cdp('Browser.getWindowForTarget', {})
  await task.cdp('Browser.setWindowBounds', {windowId,bounds:{windowState:'normal'}})
  await page.screenshot({path:root+filename+'.png'})
}
await page.goto('http://127.0.0.1:8191/#/panelx/list/MOBILE_PICK/doc?id=42')
await page.waitForFunction(()=>document.body.innerText.includes('YJ-ZX-003'),undefined,{timeout:5000}).catch(()=>{})
console.log((await page.snapshot({scope:'full_page'})).split('\n').filter(x=>x.includes('输入')||x.includes('扫描')||x.includes('替代')||x.includes('textbox')).slice(-15))
console.log(await page.evaluate(()=>[document.body.innerText.slice(-590),document.querySelectorAll('.sub-option').length,document.body.scrollWidth]))
await page.evaluate(()=>document.querySelector('.sub-option')?.scrollIntoView({block:'center'}))
await shot('pick-options')
