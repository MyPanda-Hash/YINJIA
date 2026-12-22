import {task,p,site,shot,gate,view,probe} from './common.mjs'
await gate()
await p.snapshot()
console.log('送货单原赠品',await p.evaluate(()=>document.querySelector('.dst-wrap tbody .el-checkbox.is-checked')?.closest('tr').cells[11].innerText))
await p.click('loc=role:button[name="加入合单"]')
await p.waitForSelector('.gl-doc .el-table__row .el-input-number input')
await p.waitForFunction(()=>!document.querySelector('.gl .el-loading-mask')&&!document.querySelector('.gl-dialog')?.closest('[class*="enter-active"]'))
console.log('重开后',await p.evaluate(()=>[...document.querySelectorAll('.gl-doc tr.el-table__row .el-input-number input')].map(i=>i.value)))
await shot('reopen-gift','.gl-doc tr.el-table__row td:nth-child(19)')
await p.snapshot()
await p.click('.gl-dialog .el-dialog__footer button:has-text("取消")')
await p.waitForFunction(()=>![...document.querySelectorAll('.gl-dialog')].some(e=>e.offsetWidth))
console.log(await p.evaluate(async()=>{
 const all=[...document.querySelectorAll('.mpd-dialog .dst-wrap tr.el-table__row')]
 let i=-1
 const rows=all.map(r=>{if(r.cells.length===14)i++;return {index:i,no:r.cells[r.cells.length-9].innerText.trim(),line:r.cells[r.cells.length-8].innerText.trim(),qty:Number(r.cells[r.cells.length-4].innerText)}})
 const res=await fetch('/api/px/push/lines',{method:'POST',headers:{Authorization:'Bearer '+localStorage.getItem('mes_token'),'Content-Type':'application/json'},body:JSON.stringify({panelCode:'PU_ORDER',action:'生成送料暂收单',sourceNos:[...new Set(rows.map(r=>r.no))]})})
 const {code,data}=await res.json()
 return [code,Object.keys(data||{}),data?.docs?.map(d=>[...new Set(rows.filter(r=>r.no===d.sourceNo).map(r=>r.index)),d.lines.map(l=>[l.行号,l.剩余数量]),rows.filter(r=>r.no===d.sourceNo).map(r=>[r.line,r.qty])])]
}))
