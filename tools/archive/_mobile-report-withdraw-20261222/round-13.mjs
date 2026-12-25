const name='mobile-report-withdraw-20261222'
const task=(await listTaskSpaces()).some(s=>s.name===name) ? await useTaskSpace(name) : await createTaskSpace(name)
const page=task.page('p1')
const shot=async name=>{
  const {windowId}=await page.cdp('Browser.getWindowForTarget',{})
  await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}})
  await page.screenshot({path:new URL(name+'.png',import.meta.url).pathname.slice(1)})
}
const settle=()=>page.evaluate(async()=>{await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))); await Promise.allSettled(document.getAnimations().filter(a=>a.effect.getTiming().iterations===1).map(a=>a.finished))})
const mobile=async(width=375)=>{await page.cdp('Emulation.setDeviceMetricsOverride',{width,height:812,deviceScaleFactor:1,mobile:true});await settle()}
await mobile()
const click=async (sel,i=0)=>{
 await page.snapshot({scope:'full_page'})
 await page.evaluate(([sel,i])=>{const b=document.querySelectorAll(sel)[i]; if(!b||!b.offsetHeight||b.disabled)throw Error(sel);b.click()},[sel,i])
 await settle()
}
const start=async(lang='zh-CN')=>{
  await page.goto('http://localhost:5173/report-withdraw-test.html?lang='+lang)
  await page.waitForSelector('.mp-line')
  await page.snapshot({scope:'full_page'})
}
const {default:assert}=await import('node:assert/strict')
await start()
await shot('mine')
await click('.mp-line button')
await shot('confirm-mobile')
await click('.mp-withdraw .mp-cap-actions button')
assert.equal(await page.evaluate(()=>window.historyLog.length),1)
await click('.mp-line button',1)
await click('.mp-withdraw .mp-cap-actions button',1)
assert.match(await page.evaluate(()=>document.querySelector('.mp-withdraw [role=alert]').innerText),/后道工序/)
await shot('blocked-mobile')
await click('.mp-withdraw .mp-cap-actions button')
await click('.mp-line button')
await click('.mp-withdraw .mp-cap-actions button',1)
await page.waitForSelector('.mp-qty input')
await page.snapshot({scope:'full_page'})
const check=await page.evaluate(()=>({
 history:window.historyLog, qty:document.querySelector('.mp-qty input').value,
 buttons:document.querySelectorAll('.mp-line button').length,
 rows:document.querySelectorAll('.mp-line').length,
 width:document.body.scrollWidth,
 op:document.querySelector('.mp-op.is-active').innerText
}))
console.log(check)
assert.deepEqual(check.history,[['mine',null,null],['withdraw',1,null],['withdraw',3,null],['context',null,2]])
assert.equal(check.qty,'0.00')
assert.equal(check.buttons,1)
assert.equal(check.rows,1)
assert.doesNotMatch(await page.evaluate(()=>document.querySelector('.mp-right').innerText),/A02|0097|80 pcs/)
assert.equal(check.width,375)
assert.match(check.op,/180 \/ 500/)
await page.evaluate(()=>document.querySelector('.mp-qty').scrollIntoView({block:'center'}))
await shot('correction')
await page.fill('.mp-qty input','12')
await page.press('.mp-qty input','Tab')
await settle()
await click('.mp-submit button')
assert.match(await page.evaluate(()=>document.querySelector('.mp-op').innerText),/192 \/ 500/)
assert.match(await page.evaluate(()=>document.querySelector('.mp-line').innerText),/12 pcs/)
assert.equal(await page.evaluate(()=>document.querySelectorAll('.mp-line').length),2)
assert.doesNotMatch(await page.evaluate(()=>document.querySelector('.mp-right').innerText),/A02|0097|80 pcs/)
for(const lang of ['en','ja']){
  await mobile(360)
  await page.goto('http://localhost:5173/report-withdraw-test.html?lang='+lang)
  await page.waitForSelector('.mp-line')
  await click('.mp-line button')
  console.log(lang,await page.evaluate(()=>[document.body.scrollWidth,document.querySelector('.mp-right').innerText,document.querySelector('.mp-withdraw').innerText]))
  await shot('confirm-'+lang)
}
