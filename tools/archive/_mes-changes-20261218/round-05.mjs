const task=await useTaskSpace('pick-main-material-20261104')
const page=task.page('p1')
const {fileURLToPath}=await import('node:url')
const view=async height=>page.cdp('Emulation.setDeviceMetricsOverride',{width:430,height,deviceScaleFactor:1,mobile:true})
const snap=async()=>console.log((await page.snapshot({scope:'full_page'})).slice(-1700))
const shot=async name=>{
 const {windowId}=await page.cdp('Browser.getWindowForTarget',{})
 await task.cdp('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}})
 await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations===1).map(a=>a.finished.catch(()=>{})))})
 await page.screenshot({path:fileURLToPath(new URL('view-'+name+'.png',import.meta.url))})
}

await view(690)
await page.evaluate(async()=>{
 const meta=document.createElement('meta')
 meta.name='viewport';meta.content='width=device-width, initial-scale=1'
 document.head.append(meta)
 const router=window.probe.router
 router.addRoute({path:'/mix',component:(await import('/src/views/mobile/MobileMixDoc.vue')).default})
 router.addRoute({path:'/pick',component:(await import('/src/views/mobile/MobilePickDoc.vue')).default})
 const req=(await import('/src/core/request.js')).default
 const state=window.demo={kg:10.8428,feeds:[1,2].map(i=>({称量id:i,重量:12,实际用量:12,物料批次:'LOT',称量人:'示例操作员',称量时间:'10:0'+i})),weights:[],draft:null}
 const main={物料编号:'A-58-01',物料名称:'主料',单位:'kg',应投:34.8428,本批应投:34.8428}
 const aux={物料编号:'HP-08',物料名称:'HP-08',单位:'g',应投:12049.1444,本批应投:12049.1444}
 const pick={行号:1,编码:'HP-08',名称:'HP-08',单位:'g',规格:'直径0.8mm',仓库:'演示仓',BOM用量:527343.211,已提交数量:50000,可用总量:580000,批次:[{仓库:'演示仓',仓库编码:'W',批号:'LOT',现存量:580000}]}
 const order={工单号:'DEMO-18',工单行号:1,产品编码:'DEMO',产品名称:'分次称重验证',计量单位:'kg',已混批次:0}
 const sum=arr=>Number(arr.reduce((s,r)=>s+r.重量,0).toFixed(4))
 const mat=()=>({...main,实投:sum(state.feeds),待投:34.8428-sum(state.feeds),物料批次:'LOT',行id:1,称量明细:state.feeds,实投物料编号:state.feeds.length?main.物料编号:''})
 const semi=()=>({...order,混料单号:'PL-DEMO',批次号:'LOT',复称明细:state.weights,复称合计:sum(state.weights),投料合计:46.892,明细:[]})
 const doc=()=>({...order,id:321,状态:'未完成',领料类型:'混料',revision:'v1',需求数量合计:527343.211,已领数量合计:50000,可领数量合计:477343.211,领料明细:[{...pick,数量:state.draft?.qty||0}]})
 req.defaults.adapter=async config=>{
   const b=JSON.parse(config.data||'{}')
   let data={}
   switch(config.url) {
   case '/dc/monitor': data={deviceId:7,devices:[{id:7,type:'电子秤'}],points:[{name:'重量',unit:'kg',status:'normal',valueNum:state.kg,at:new Date().toISOString()}]};break
   case '/px/mix/task': data={...order,整单应投合计:46.8919,剩余应投合计:46.8919,本批混料重量:46.8919,明细:[mat(),aux]};break
   case '/px/mix/scanMaterial': data=mat();break
   case '/px/mix/scan': state.feeds.push({称量id:state.feeds.length+1,重量:b.实际用量,实际用量:b.实际用量,物料批次:b.物料批次});data={实际用量:sum(state.feeds)};break
   case '/px/semi/print/doc': data=semi();break
   case '/px/semi/print/append': state.weights.push({行id:state.weights.length+1,重量:b.重量,称量人:'测试'});data=semi();break
   case '/px/mobilePick/doc': data=doc();break
   case '/px/mobilePick/scanMaterial': data=pick;break
   case '/px/mobilePick/setQty': state.draft=b;data=doc();break
   default: throw Error('无模拟请求 '+config.url)
   }
   return {config,status:200,data:{code:200,data:structuredClone(data)}}
 }

 await router.push('/pick?id=321')
})
await page.waitForFunction(()=>document.querySelector('.mp')?.innerText.includes('527.343211'),undefined,{timeout:3600}).catch(()=>{})
console.log(await page.evaluate(()=>window.probe.errors))
await snap()
