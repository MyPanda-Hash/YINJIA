import {task,p,site,shot,gate,view,probe} from './common.mjs'
await gate()
const sel='.as-panel-RD_APPROVAL .as-row:nth-child(6) textarea'
await p.snapshot({scope:'full_page'})
if(!await p.evaluate(s=>document.querySelectorAll(s).length===1&&document.querySelector(s).value==='',sel))throw Error('需要空白测试草稿')
await p.fill(sel,'测试目标为连续运行后复测尺寸和流量，记录每轮数据并核对差异。'.repeat(15))
await p.waitForFunction(s=>document.querySelector(s).offsetHeight>95,sel)
console.log('长文本',await p.evaluate(s=>{const t=document.querySelector(s),a=[...document.querySelectorAll('.as-panel-RD_APPROVAL .as-row')];return [a.map(n=>n.offsetHeight),t.value.length,t.scrollHeight,t.clientHeight,a[6].getBoundingClientRect().top-t.getBoundingClientRect().bottom]},sel))
await shot('approval','.as-panel-RD_APPROVAL .as-row:nth-child(6)',240,645)
await p.reload()
await p.waitForFunction(s=>document.querySelector(s)?.value==='',sel)
await gate()
await view('panelx/list/RD_SPEC_DOC','.rsp-page-tab')
console.log((await p.snapshot({scope:'full_page'})).split('\n').filter(l=>/检验项目及标准|产品信息$|修订记录|检验依据|标准库勾选/.test(l)).slice(-8))
