import {task,p,site,shot,gate,view,probe} from './common.mjs'
await gate()
console.log(await p.evaluate(async()=>{
 const mark=JSON.parse(sessionStorage.getItem('mes_fresh_draft')||'null')
 const headers={Authorization:'Bearer '+localStorage.getItem('mes_token')}
 const facts=[]
 for(const no of ['LXA-2026-12-0003','LXA-2026-12-0004']){
 const read=async path=>await (await fetch('/api/px/'+path,{headers})).json()
 const h=await read('getApprovalHistory?panelCode=RD_APPROVAL&code='+no)
 const d=await read('getFormDescriptor?panelCode=RD_APPROVAL&code='+no)
 facts.push({no,mark:mark?.panel==='RD_APPROVAL'&&mark?.no===no,trail:h.data?.length,keys:Object.keys(d.data||{}),rows:Object.values(d.data?.detailData||{}).map(l=>l.length)})
 }
 return facts
}))
