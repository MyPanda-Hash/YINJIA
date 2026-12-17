import {task,p,site,shot,gate,view,probe} from './common.mjs'
await gate()
console.log('时钟',new Date().toISOString(),await p.evaluate(async()=>{
const headers={Authorization:'Bearer '+localStorage.getItem('mes_token'),'Content-Type':'application/json'}
const build=await (await fetch('/api/build',{headers})).json()
const {data}=await(await fetch('/api/px/queryFormDataList',{method:'POST',headers,body:JSON.stringify({panelCode:'RD_APPROVAL',pageNo:1,pageSize:50,condition:{},keyword:''})})).json()
const blank=data.list.filter(r=>r.单据状态==='草稿'&&r.单据日期==='2026-12-17'&&!r.客户名&&!r.立项背景&&!r.文档编号)
return [build.data.serverTime,blank.map(r=>[r.单据编号,Object.keys(r).filter(k=>r[k])]),Object.keys(localStorage).filter(k=>k.includes('draft')&&k.includes('RD_APPROVAL')).map(k=>[k,localStorage.getItem(k)?.slice(0,27)])]
}))
