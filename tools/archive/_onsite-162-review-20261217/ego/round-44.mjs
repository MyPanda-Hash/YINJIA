import {task,p,site,shot,gate,view,probe} from './common.mjs'
await gate()
console.log('本轮建单请求',await p.evaluate(()=>performance.getEntriesByType('resource').filter(x=>/callButton|generate|push\/merge/.test(x.name)).map(x=>[new URL(x.name).pathname,x.responseStatus])))
await p.snapshot()
await p.click('text="品质管理"')
await p.waitForFunction(()=>document.body.innerText.includes('检验规范')||document.body.innerText.includes('来料品质'),undefined,{timeout:3100}).catch(()=>{})
console.log((await p.snapshot()).split('\n').filter(l=>/检验规范|流程监控及数据汇总|检验数据"|来料品质|制程品质|质量单据/.test(l)).slice(0,8))
console.log(await p.evaluate(()=>[...document.querySelectorAll('*')].filter(e=>e.children.length===0&&e.innerText==='检验规范'&&e.offsetWidth>0).map(e=>[e.outerHTML.slice(0,90),e.parentElement.className,e.parentElement.parentElement.className])))
console.log('立项申请复核',await p.evaluate(async()=>{
const headers={Authorization:'Bearer '+localStorage.getItem('mes_token'),'Content-Type':'application/json'}
const {data}=await(await fetch('/api/px/queryFormDataList',{method:'POST',headers,body:JSON.stringify({panelCode:'RD_APPROVAL',pageNo:1,pageSize:50,condition:{},keyword:''})})).json()
return [data.totalSize,Object.keys(data.list[0]).filter(k=>/时间|日期|编号|单号/.test(k)),data.list.slice(0,5).map(t=>[t.单据日期,t.单据状态,t.asp_time1,!!(t.客户名||t.立项背景||t.文档编号)])]
}))
