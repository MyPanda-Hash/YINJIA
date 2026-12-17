import {task,p,site,shot,gate,view,probe} from './common.mjs'
await gate()
const shown=await p.evaluate(()=>[...document.querySelectorAll('.nav-modules')].filter(n=>n.offsetWidth&&n.innerText.includes('检验规范')).length)
if(shown)await shot('menu','.nav-modules:has(.nav-module)',158,190)
console.log(await p.evaluate(async()=>{
const headers={Authorization:'Bearer '+localStorage.getItem('mes_token')}
const params=new URLSearchParams({panelName:'立项申请',start:'2026-12-17',end:'2026-12-17'})
const r=await (await fetch('/api/sys/usageLog/grouped?'+params,{headers})).json()
return [r.code,r.data?.total,r.data?.groups.flatMap(g=>g.rows.filter(t=>t.panelName.includes('立项申请')).map(x=>[new Date(x.createdAt).toLocaleTimeString('zh-CN',{timeZone:'Asia/Hong_Kong'}),x.actionName,g.userName===JSON.parse(localStorage.getItem('mes_user')).userName,!!x.docNo])).slice(0,15)]
}))
