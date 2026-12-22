import {task,p,site,shot,gate,view,probe} from './common.mjs'
await gate()
await p.snapshot()
await p.click('.dsr-grid tbody tr .dsr-no >> nth=2')
await p.waitForFunction(()=>document.querySelectorAll('.dsr-grid tbody tr')[2]?.classList.contains('active'))
await p.snapshot()
await p.click('.act-name:text-is("生单")')
await p.waitForSelector('.bsd-batch-inp input:not([disabled])',{timeout:5000}).catch(()=>{})
const facts=await p.evaluate(()=>[document.querySelector('.bsd-batch-inp input')?.disabled,[...document.querySelectorAll('.bsd tbody .el-table__row td:nth-child(17) input')].map(e=>[Number(e.value),e.disabled]),document.querySelector('.bsd-ratio input')?.value])
console.log('读数',facts)
const sel='.bsd tbody .el-table__row td:nth-child(17) input:not([disabled]) >> nth=0'
if(facts[0]===false&&facts[1].some(([v,d])=>v>=2&&!d)){
 await p.snapshot()
 await p.fill(sel,'2')
 await p.press(sel,'Tab')
 await p.fill('.bsd-batch-inp input','CHECK-162')
 await p.press('.bsd-batch-inp input','Tab')
 console.log('读回',await p.evaluate(()=>[document.querySelector('.bsd-batch-inp input').value,document.querySelector('.bsd tbody .el-table__row td:nth-child(17) input:not([disabled])').value]))
 await shot('batch','.bsd-batch-note')
}
await p.snapshot()
await p.click('loc=role:button[name="关闭此对话框"]')
await p.waitForSelector('.bsd-batch-inp',{state:'hidden'})
console.log('只填写后退出')
