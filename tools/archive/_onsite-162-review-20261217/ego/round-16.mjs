import {task,p,site,shot,gate,view,probe} from './common.mjs'
await gate()
await p.snapshot()
const gift='.gl-doc tr.el-table__row td:nth-child(19) input'
const qty='.gl-doc tr.el-table__row td:nth-child(18) input'
if(!await p.evaluate(f=>f.every(s=>document.querySelectorAll(s).length===1)&&document.querySelector('.gl-doc tr.el-table__row td:nth-child(19) input').value===''&&Number(document.querySelector('.gl-doc tr.el-table__row td:nth-child(18) input').value)===3000,[gift,qty])) throw Error('非本轮测试行')
for(const [sel,value] of [[gift,'3'],[qty,'11'],['.gl-batch-inp input','VERIFY-1217']]){
 await p.fill(sel,value)
 await p.press(sel,'Tab')
}
console.log('变更后仅界面',await p.evaluate(()=>[...document.querySelectorAll('.gl-batch-inp input,.gl-doc tr.el-table__row .el-input-number input')].map(i=>i.value)))
await p.snapshot()
await p.click('.gl-dialog .el-dialog__footer button:has-text("取消")')
await p.waitForFunction(()=>![...document.querySelectorAll('.gl-dialog')].some(e=>e.offsetWidth))
console.log('取消后',await p.evaluate(()=>[...document.querySelectorAll('.el-dialog')].filter(e=>e.offsetWidth).map(e=>e.className)))
