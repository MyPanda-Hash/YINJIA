import {task,p,site,shot,gate,view,probe} from './common.mjs'
await gate()
console.log((await p.snapshot({scope:'full_page'})).split('\n').filter(l=>/spinbutton|本次送料数量|批次号.*ref/.test(l)).slice(-10))
console.log(await p.evaluate(()=>[...document.querySelectorAll('.bsd tbody .el-table__row')].map(r=>[r.cells[16].querySelector('input')?.outerHTML.slice(0,285),r.cells[16].querySelector('input')?.closest('[aria-disabled=true]')?.className,r.querySelector('.el-checkbox')?.className,document.querySelector('.bsd-batch-inp input').disabled])))
