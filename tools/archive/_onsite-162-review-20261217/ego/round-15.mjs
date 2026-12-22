import {task,p,site,shot,gate,view,probe} from './common.mjs'
await gate()
const s=await p.snapshot()
console.log(s.split('\n').filter(t=>/合单生单|取消|确定|生成|本次送料/.test(t)).slice(-11))
console.log(await p.evaluate(()=>[...document.querySelectorAll('.gl-doc tr.el-table__row')].map(e=>[e.cells[11]?.innerText,[...e.querySelectorAll('.el-input-number input')].map(i=>i.value),e.cells[17]?.outerHTML.slice(0,155)])))
console.log(await p.evaluate(()=>[...document.querySelectorAll('.gl-dialog .el-dialog__footer button')].map(b=>[b.innerText,b.disabled])))
