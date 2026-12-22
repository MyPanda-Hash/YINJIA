import {task,p,site,shot,gate,view,probe} from './common.mjs'
await gate()
console.log((await p.snapshot()).split('\n').filter(t=>/dialog |加入合单|已选|送货单|关闭此/.test(t)).slice(-12))
console.log(await p.evaluate(()=>[...document.querySelectorAll('.el-dialog')].map(d=>[d.className,d.offsetWidth,d.closest('.el-overlay')?.style.display,d.querySelector('.el-dialog__title')?.innerText,d.querySelectorAll('.dst-wrap tbody .el-checkbox.is-checked').length,d.querySelectorAll('.dst-wrap tbody .el-checkbox').length])))
