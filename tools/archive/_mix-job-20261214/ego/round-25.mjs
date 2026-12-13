const task = await useTaskSpace('mix-job-20261214')
const page = task.page('p1')
const w = await page.cdp('Browser.getWindowForTarget', {})
if (w?.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
await page.cdp('Emulation.setDeviceMetricsOverride', {width:390,height:844,deviceScaleFactor:1,mobile:true})
await page.reload()
await page.waitForFunction(()=>!!document.querySelector('.mr-page') && document.querySelector('script[type=module]')?.src.includes('index-Dr2KanJI'),null,{timeout:6000})
// Only the scale telemetry is simulated. All mixing requests go to the local MES test ledger.
await page.evaluate(() => {
  if (location.host !== '127.0.0.1:18091') throw Error('Local test only')
  window.mixTestKg=2
  const open=XMLHttpRequest.prototype.open
  XMLHttpRequest.prototype.open=function(method,url,...args){
    if(new URL(url,location.href).pathname.endsWith('/dc/monitor')){
      this.addEventListener('load',()=>{
        const reading=JSON.stringify({code:200,data:{deviceId:1412,devices:[{id:1412,name:'验证电子秤'}],
          points:[{name:'重量',unit:'kg',status:'normal',at:new Date().toISOString(),valueNum:window.mixTestKg}]}})
        Object.defineProperty(this,'responseText',{value:reading})
        Object.defineProperty(this,'response',{value:reading})
      },{once:true})
    }
    return open.call(this,method,url,...args)
  }
})
await page.goto('http://127.0.0.1:18091/#/panelx/list/MOBILE_MIX_SCAN/doc?wo=GD-2026-11-0018&line=1')
await page.waitForSelector('css=.mp-line',{timeout:6000})
console.log('fresh',await page.evaluate(()=>[document.querySelector('[placeholder^="如 50"]').value, document.querySelectorAll('.mp-line').length,document.querySelector('.mp-line').outerHTML.slice(0,96)]))
await page.fill('css=input[placeholder="如 50（kg）"]','10')
await page.waitForFunction(()=>document.body.innerText.includes('本锅混料重量 10 kg'),null,{timeout:4500})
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
await weigh('A-32-26','A',2)
await weigh('A-32-26','A',3)
await page.evaluate(()=>document.querySelector('.mp-line summary').click())
await (async (sel,block='center')=>{await page.evaluate(({sel,block})=>document.querySelector(sel).scrollIntoView({block,behavior:'instant'}),{sel,block})})('.mp-line')
console.log(await page.evaluate(()=>document.querySelector('.mp-line').innerText))
await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-mix-job-20261214/weigh-log-final.png'})
