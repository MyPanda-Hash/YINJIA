import {connect} from './_site.mjs'
const {list,get,board}=await connect('YJ')
const rows = await board()
console.log(rows.map(r=>[r.id,r.项目编号,r.说明===r.项目编号]))
const apps=await list('RD_APPROVAL')
const plans=await list('RD_PLAN')
const prod=await list('RD_PROD_INFO')
const ids=new Set(rows.map(r=>r.项目编号))
for (const a of apps) {
  const matches=ids.has(a.单据编号)||ids.has(a.文档编号)
  const n=a.文档编号 ? (await get('progress/dataSheets?code='+encodeURIComponent(a.文档编号))).map(v=>[v.panelCode,v.docNo||v.code,v.status]) : []
  console.log(matches?'in ':'out',a.单据编号,a.文档编号,a.单据日期,a.单据状态, a.项目名称||'', n.length, JSON.stringify(n).slice(0,180))
}
for (const p of plans.filter(p=>p.文档编号?.startsWith('LXA-'))) console.log(p.文档编号,'其他引用',(await get('progress/dataSheets?code='+encodeURIComponent(p.文档编号))).length)
for (const p of prod) console.log('prod',p.单据编号,p.立项编号,p.立项文档编号,p.项目编号, p.单据状态)
console.log('productKeys', [...new Set(prod.flatMap(p=>Object.keys(p)))].filter(k=>k.includes('项')||k.includes('编号')))
console.log('approvalKeys',[...new Set(apps.flatMap(p=>Object.keys(p)))].filter(k=>k.includes('项')||k.includes('编号')))
