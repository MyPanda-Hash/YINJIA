import {task,p,site,shot,gate,view,probe} from './common.mjs'
await gate()
console.log((await p.snapshot()).split('\n').filter(l=>/品质管理|检验规范|流程监控及数据汇总/.test(l)).slice(0,8))
console.log(await p.evaluate(()=>[...document.querySelectorAll('*')].filter(e=>e.children.length===0&&e.innerText==='品质管理'&&e.offsetWidth>0).map(e=>[e.outerHTML.slice(0,88),e.parentElement.className])))
console.log('复核数量', (await probe(['QC_INSP_REC','RD_APPROVAL','RD_PROD_INFO','RD_SPEC_DOC','RD_SPIKE_WATER','RD_FILTER_EFF'])).map(([code,status,n])=>[code,status,n]))
