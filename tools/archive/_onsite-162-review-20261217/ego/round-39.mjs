import {task,p,site,shot,gate,view,probe} from './common.mjs'
await gate()
console.log('首单可用量',await p.evaluate(()=>[...document.querySelectorAll('.bsd .el-table__row')].map(r=>r.cells[10].innerText)))
await p.snapshot()
await p.click('loc=role:button[name="关闭此对话框"]')
await p.waitForSelector('.bsd-batch-inp',{state:'hidden'})
console.log('采购订单列表',await p.evaluate(()=>[document.querySelectorAll('.dsr-grid tbody tr .dsr-no').length,document.querySelector('.dsr-grid tbody .dsr-no')?.outerHTML.slice(0,90),[...document.querySelectorAll('.dsr-grid thead th')].map(n=>n.innerText)]))
console.log(await p.evaluate(async()=>{
 const headers={Authorization:'Bearer '+localStorage.getItem('mes_token'),'Content-Type':'application/json'}
 const numbers=[...document.querySelectorAll('.dsr-grid tbody tr .dsr-no')].map(e=>e.innerText.trim()).slice(0,12)
 if(!numbers.length)return '无选单栏'
 const res=await fetch('/api/px/push/lines',{method:'POST',headers,body:JSON.stringify({panelCode:'PU_ORDER',action:'生成送料暂收单',sourceNos:numbers})})
 const {code,data}=await res.json()
 if(!data?.docs)return [code]
 const idx=numbers.findIndex(n=>data.docs.find(d=>d.sourceNo===n)?.lines?.some(r=>r.剩余数量>2&&!r.lineKey.includes('@')))
 if(idx<0)return [idx]
 const q=await (await fetch('/api/px/puPrint/quotas?orderNo='+encodeURIComponent(numbers[idx])+'&format='+encodeURIComponent('无金额'),{headers})).json()
 return [idx,q.code,q.data?.限额,q.data?.超送比例]
}))
