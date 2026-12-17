// 仅走项目已有的常规业务登录。只看单据编号、状态、汇总，不输出人员、供应商或票据内容。
import { login,api } from '../_qc-insp-verify-20261106/_lib.mjs'
import assert from 'node:assert/strict'
const base='http://36.140.66.163:8090'
for (const factory of ['YJ','YJ_TEST']){
 const {token,user}=await login(base,{factory}).catch(()=>{throw Error('业务登录未成功')})
 assert.equal(user.factory,factory)
 const {getJson,postJson}=api(base,token)
 const checked=r=>{assert.equal(r.code,200);return r.data}
 const get=async path=>checked(await getJson('/api/'+path))
 const list=async (panelCode,condition={},pageNo=1,keyword='')=>checked(await postJson('/api/px/queryFormDataList',{panelCode,condition,pageNo,pageSize:50,keyword}))
 assert.equal((await get('auth/userinfo')).factory,factory)
 const b=await get('build')
 console.log(factory,b.indexChunk,b.staticBuiltAt,b.serverTime)
 if(factory==='YJ'){
  for(const code of ['JYSJ-2026-12-0048','JYSJ-2026-12-0049']){
   const h=await get('px/getApprovalHistory?panelCode=QC_INSP_REC&code='+code)
   const row=(await list('QC_INSP_REC',{},1,code)).list.filter(r=>[r['编号'],r['单据编号']].includes(code))
   console.log(code,'命中',row.length,row[0]?.单据状态,'按时间',h.map(r=>[r.action,r.result,r.createTime]))
  }
 }
 const ratio=await get('supplier/portal/defaults')
 const accts=await get('supplier/portal/accounts')
 console.log('送货默认比例',ratio.overRatio,'覆盖中高于20%的条数',accts.filter(x=>Number(x.printOverRatio)>.2).length)
 for (const condition of [{},{_statusTab:'todo'}]){
  const res=await list('QC_INSP_REC',condition)
  const pg2=res.totalSize>50?await list('QC_INSP_REC',condition,2):null
  const seen=new Set(res.list.map(r=>r.单据编号||r.编号))
  console.log(condition._statusTab||'all',res.totalSize,'第一页',res.list.length,'第二页',pg2?.list.length||0,'重复',pg2?.list.filter(r=>seen.has(r.单据编号||r.编号)).length||0,'状态',[...new Set(res.list.map(r=>r.单据状态))])
 }
 for(const code of ['QC_INSP_REC_DETAIL','QC_SELF_INSP_REC_DETAIL']){
  const s=await get('qc/materialSummary?panelCode='+code)
  console.log(code,Array.isArray(s)?s.length:Object.keys(s),s.totals)
 }
 if(factory==='YJ_TEST'){
  for(const [code,fields] of [['RD_APPROVAL',['客户名','立项背景','文档编号']],['RD_PROD_INFO',['产品编号','产品名称','客户名称']]]){
   const l=await list(code)
   console.log(code,'可复用空表',l.list.filter(r=>['草稿',''].includes(r.单据状态||'')&&fields.every(k=>!String(r[k]||'').trim())).length)
  }
 }
}
