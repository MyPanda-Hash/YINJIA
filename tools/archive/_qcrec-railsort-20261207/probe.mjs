const BASE='http://127.0.0.1:8090'
const login=async()=>{const r=await fetch(BASE+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({userName:'admin',password:'123456'})});const j=await r.json();if(!j.data?.token){console.log('LOGIN FAIL',JSON.stringify(j).slice(0,300));process.exit(1)}return j.data.token}
const t=await login()
const H={Authorization:'Bearer '+t}
for (const code of ['QC_RECV','PURCHASE_IN','QC_BHC','QC_INSP']) {
  const c=await (await fetch(BASE+'/api/px/getPanelConfig?panelCode='+code,{headers:H})).json()
  console.log(code,'pendingSort=',c.data?.metadata?.pendingSort)
}
const q=async(code,sort)=>{
  const r=await fetch(BASE+'/api/px/queryFormDataList',{method:'POST',headers:{'Content-Type':'application/json',...H},body:JSON.stringify({panelCode:code,condition:{},pageNo:1,pageSize:8,sortMode:sort})}).then(r=>r.json())
  return (r.data?.list||[]).map(x=>[x['单据编号']||x['编号'],x['单据状态']])
}
console.log('QC_RECV time   :',JSON.stringify(await q('QC_RECV','time')))
console.log('QC_RECV pending:',JSON.stringify(await q('QC_RECV','pending')))
