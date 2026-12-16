import {connect} from './_site.mjs'
const {list,get,board}=await connect('YJ')
const overview=await get('rdDevOverview')
console.log('plans',overview.plans,'products',overview.products.length,overview.products.filter(p=>p.立项文档编号).map(p=>[p.单据编号,p.立项文档编号]))
for(const panelCode of ['RD_ALKALINE','RD_DROP_PREC']) {
  const docs=await list(panelCode)
  console.log(panelCode,docs.length,docs.filter(d=>['PH-2026-11-0002','DP-2026-11-0001'].includes(d.单据编号)).map(d=>[d.单据编号,d.文档编号,d.单据状态]))
}
const flow=await get('rdFlow')
console.log('rdFlow',flow.projects.length,flow.truncated,Object.keys(flow.projects[0]||{}))
const rows=await board()
console.log('before',rows.map(r=>[r.id,r.项目编号,r.状态]))
