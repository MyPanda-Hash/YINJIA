const task = await useTaskSpace('mix-job-20261214')
const page = task.page('p1')
const w = await page.cdp('Browser.getWindowForTarget', {})
if (w?.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
await page.cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true})
await page.goto('http://127.0.0.1:18091/assets/mix-record-CTxtywpI.html#/panelx/list/MOBILE_MIX_QUERY')
await page.reload()
await page.waitForSelector('css=.mq-row input',{timeout:9000})
const snap = await page.snapshot()
if (!snap.includes('扫半成品标识卡上的二维码') || !snap.includes('查询')) throw Error('Expected semi-finished label scan')
const batch='2026121401'
// 测试账套只有旧单。浏览器内给本次示例编码返回一锅两行、第一行两次称量的样例，不写库。
await page.evaluate((batch)=>{
  const doc={
    单据编号:'PL-DEMO-02',混料主单号:'HL-DEMO',混料批次:2,配料批次号:batch,
    产品名称:'样例产品',产品编号:'DEMO',工单号:'WO-DEMO',工单行号:1,配方版本号:'V1',
    计划用量合计:10,实际用量合计:9.98,件数:1,件:[{行id:1,序号:1,重量:9.98,物料批次号:batch,生产日期:'2026-12-14'}],
    明细:[
      {物料编号:'YJ-A',物料名:'物料 A',规格型号:'80-200',单位:'kg',物料批次:'A-001',添加比例:'60.00%',配方比例:'61.50%',本锅应投比例:'60.00%',实际投料比例:'59.92%',应投重量:'6',实投重量:'5.98',称量明细:[{重量:2},{重量:3.98}]},
      {物料编号:'YJ-B',物料名:'物料 B',规格型号:'100-200',单位:'kg',物料批次:'B-002',添加比例:'40.00%',配方比例:'38.50%',本锅应投比例:'40.00%',实际投料比例:'40.08%',应投重量:'4',实投重量:'4'}
    ]
  }
  const payload={code:200,data:{物料编码:'DEMO',物料批次号:batch,匹配方式:'编码+批次',件:doc.件,单据:[doc]}}
  const fixture=URL.createObjectURL(new Blob([JSON.stringify(payload)],{type:'application/json'}))
  const orig=XMLHttpRequest.prototype.open
  XMLHttpRequest.prototype.open=function(method,url,...opts){
    const link=new URL(url,location.href)
    if (method.toUpperCase()==='GET' && link.pathname.endsWith('/px/mix/bySemi') && link.searchParams.get('code')==='DEMO' && link.searchParams.get('batch')===batch) {
      XMLHttpRequest.prototype.open=orig
      this.addEventListener('loadend',()=>URL.revokeObjectURL(fixture))
      return orig.call(this,'GET',fixture,true)
    }
    return orig.call(this,method,url,...opts)
  }
},batch)
await page.fill('css=.mq-row input','DEMO|'+batch+'|9.98')
await page.press('css=.mq-row input','Enter')
await page.waitForFunction(()=>!!document.querySelector('.mq-line,.mq-empty,.mq-err'),undefined,{timeout:4500}).catch(()=>{})
const result=await page.evaluate(()=>{
  const lines=[...document.querySelectorAll('.mq-line')]
  lines[0]?.scrollIntoView({block:'center'})
  return {width:innerWidth,code:document.querySelector('.mq-row input').value,labels:lines.map(r=>[...r.querySelectorAll('i')].map(x=>x.innerText).join(' ')),
    first:lines[0]?.innerText, result:document.querySelector('.mq-lsum,.mq-empty,.mq-err')?.innerText,overflow:document.documentElement.scrollWidth - innerWidth}
})
console.log(result)
if (result.labels.length!==2 || !result.labels.every(x=>x==='添加比例 应投重量 实投重量 物料批次') || !result.first.includes('60.00%') || result.overflow) throw Error('Unexpected query format')
await page.screenshot({path:'D:/workspace/yinjia/_scratch/ego-mix-format-20261214/mobile-query.png'})
console.log((await page.snapshot()).slice(-390))
