import {task,p,site,shot,gate,view,probe} from './common.mjs'
await view('panelx/list/QC_INSP_REC','.qr-foot-table')
await p.waitForFunction(()=>document.querySelectorAll('.dsr-grid tr.active').length===1&&document.querySelector('.qr-foot-table th'))
console.log('检验人',await p.evaluate(()=>{const f=document.querySelector('.qr-foot-table th');return [f.innerText,f.nextElementSibling?.outerHTML.slice(0,130),document.querySelector('.dsr-grid tr.active .dsr-tag').innerText]}))
await view('panelx/list/PU_ORDER','.dsr-grid')
await p.waitForFunction(()=>document.querySelector('.dsr-grid tr.active')&&document.querySelector('.act-name'),undefined,{timeout:7000}).catch(()=>{})
console.log((await p.snapshot()).split('\n').filter(l=>/打印|生单|合单|送货单/.test(l)).slice(0,18))
console.log(await p.evaluate(()=>[...document.querySelectorAll('.act-name')].filter(t=>/生单|打印/.test(t.innerText)).map(t=>[t.innerText,t.parentNode.parentNode.className,t.parentNode.nextElementSibling?.className])))
