import {task,p,site,shot,gate,view,probe} from './common.mjs'
await gate()
const docs=await p.evaluate(()=>[...document.querySelectorAll('.dst-wrap .el-table__row')].filter(r=>r.cells.length===14).map((r,i)=>[i,...[4,10,11,13].map(n=>r.cells[n].innerText),r.cells[12].innerText!=='—']))
console.log(docs)
console.log('实际命中',await p.evaluate(()=>document.querySelectorAll('.dst-wrap .el-table__row .el-checkbox').length))
