const task = await useTaskSpace('mix-job-20261214')
const page = task.page('p1')
const w = await page.cdp('Browser.getWindowForTarget', {})
if (w?.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
await page.cdp('Emulation.setDeviceMetricsOverride', {width:390,height:844,deviceScaleFactor:1,mobile:true})
const input = 'css=input[placeholder="扫物料码或输入物料编码"]'
async function scan(tag) {
  await page.fill(input,tag)
  await page.press(input,'Enter')
}
const woReady = () => page.evaluate(()=>location.host==='127.0.0.1:18091' && location.hash.includes('GD-2026-11-0018') && document.body.innerText.includes('VTEST-001'))
if(!await woReady()) throw Error('Expected local verification order')
async function weigh(code,lot,qty,start=true) {
  const tag=code+'|UI1214-'+lot
  if(start) {
    await page.evaluate(n=>{window.mixTestKg=n},qty)
    await scan(tag)
  }
  await page.waitForFunction(({qty,tag})=>document.querySelector('.mp-mat')?.innerText.includes(tag.split('|')[1]) && Number(document.querySelector('.mp-live b')?.textContent)===qty && !document.querySelector('.mp-qty .el-button--primary')?.disabled,{qty,tag},{timeout:5500})
  await page.evaluate(()=>{
    const button=document.querySelector('.mp-qty .el-button--primary')
    button.scrollIntoView({block:'center',behavior:'instant'})
    if(button.disabled) throw Error('Waiting for stable reading')
    button.click()
  })
  await page.waitForFunction(()=>!document.querySelector('.mp-qty') && document.querySelector('input[placeholder^=扫物料]').value==='',null,{timeout:5500})
  await page.waitForFunction(()=>document.querySelector('.mp-line summary') && !document.querySelector('button.is-loading'),null,{timeout:4500})
}
await (async (sel,block='center')=>{await page.evaluate(({sel,block})=>document.querySelector(sel).scrollIntoView({block,behavior:'instant'}),{sel,block})})('.mp-batch-done')
await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-mix-job-20261214/second-pot-final.png'})
await page.evaluate(()=>[...document.querySelectorAll('.mp-batch-done button')].find(b=>b.innerText.includes('继续下一锅')).click())
await page.waitForFunction(()=>!document.querySelector('.mp-batch-done'),null,{timeout:3500})
await weigh('A-32-26','A',.1)
await (async (sel,block='center')=>{await page.evaluate(({sel,block})=>document.querySelector(sel).scrollIntoView({block,behavior:'instant'}),{sel,block})})('.mp-line')
console.log(await page.evaluate(()=>[document.body.innerText.match(/混料进度\s+\d+ \/ \d+/)?.[0],[...document.querySelectorAll('.mp-line')].map(l=>l.innerText.includes('本锅无需投料')),document.querySelector('.mp-foot-btn')?.disabled,document.documentElement.scrollWidth]))
await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-mix-job-20261214/tail-final.png'})
await page.waitForFunction(()=>!document.querySelector('.mp-foot-btn')?.disabled && !!document.querySelector('.mp-foot-btn'),null,{timeout:4000})
console.log(await page.evaluate(()=>[document.querySelector('input[placeholder^="如 50"]').value,[...document.querySelectorAll('.mp-line')].map(l=>l.querySelector('.mp-q-row.ok b')?.innerText),document.querySelector('.mp-foot-btn').innerText]))
await page.evaluate(()=>document.querySelector('.mp-foot-btn').click())
await page.waitForSelector('css=.el-message-box',{timeout:4000})
await (async label=>{
await page.waitForFunction(t=>[...document.querySelectorAll('.el-message-box button')].some(b=>b.innerText.trim()===t),label,{timeout:3500})
await page.evaluate(t=>[...document.querySelectorAll('.el-message-box button')].find(b=>b.innerText.trim()===t).click(),label)
await page.waitForFunction(()=>!document.querySelector('.el-message-box'),null,{timeout:4000})
})('确定提交')
await page.waitForFunction(()=>document.body.innerText.includes('本锅已提交') && !!document.querySelector('button') && !document.querySelector('button.is-loading'),null,{timeout:4800})
console.log(await page.evaluate(()=>[document.body.innerText.match(/混料主单号\s+HL\d+/)?.[0],document.body.innerText.slice(document.body.innerText.lastIndexOf('本锅已提交'),document.body.innerText.lastIndexOf('本锅已提交')+150),document.querySelector('[placeholder^="如 50"]')?.value]))
console.log(await page.evaluate(()=>document.querySelector('.mp-batch-done').innerText))
await page.goto('http://127.0.0.1:18091/#/panelx/list/MOBILE_MIX_SCAN')
await page.waitForSelector('css=input[placeholder^="主单号"]',{timeout:4200})
console.log(await page.evaluate(()=>[...document.querySelectorAll('input')].map(x=>x.placeholder).slice(0,5)))
