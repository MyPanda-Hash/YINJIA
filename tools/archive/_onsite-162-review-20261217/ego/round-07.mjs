import {task,p,site,shot,gate,view,probe} from './common.mjs'
await gate()
console.log((await p.snapshot()).split('\n').filter(x=>/查询|检验数据汇总|查看明细/.test(x)).slice(0,8))
console.log(await p.evaluate(()=>[...document.querySelectorAll('.material-summary button')].filter(e=>e.offsetWidth).map(e=>[e.innerText,e.outerHTML.slice(0,110)])))
