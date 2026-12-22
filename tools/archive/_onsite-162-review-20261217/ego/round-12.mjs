import {task,p,site,shot,gate,view,probe} from './common.mjs'
await gate()
console.log(await p.evaluate(()=>[...document.querySelectorAll('.mpd-dialog .el-table')].filter(el=>el.offsetWidth).map(el=>[el.className,el.closest('.el-dialog__footer')!==null,[...el.querySelectorAll('thead th')].map(t=>t.innerText),el.querySelectorAll('tbody tr').length,el.querySelector('tbody tr')?.firstChild.outerHTML.slice(0,160)])))
console.log((await p.snapshot()).split('\n').filter(x=>/暂无|^\s+radio |选中|已选|共 [0-9]+ 条/.test(x)).slice(-9))
