import {task,p,site,shot,gate,view,probe} from './common.mjs'
await view('panelx/list/PU_ORDER','.act-name')
await p.waitForSelector('.dsr-grid tr.active',{timeout:3000}).catch(()=>{})
console.log('toolbar',await p.evaluate(()=>[...document.querySelectorAll('.act-name')].filter(t=>t.innerText==='生单').map(t=>[t.outerHTML.slice(0,112),t.parentElement.className])))
await p.snapshot()
await p.click('.act-name:text-is("生单")')
await p.waitForFunction(()=>document.querySelector('.el-dialog__body input')||document.querySelector('.el-message'),undefined,{timeout:3800}).catch(()=>{})
console.log((await p.snapshot()).split('\n').filter(t=>/dialog |本次送料|批次号|可送上限|取消.*ref|送货单数量/.test(t)).slice(-10))
console.log(await p.evaluate(()=>[...document.querySelectorAll('.el-dialog')].filter(e=>e.offsetWidth).map(d=>[d.className,[...d.querySelectorAll('input')].filter(t=>t.offsetWidth).slice(0,12).map(t=>[t.parentNode.parentNode.className,t.value?.length,t.disabled]),[...d.querySelectorAll('thead th')].map(e=>e.innerText)])))
