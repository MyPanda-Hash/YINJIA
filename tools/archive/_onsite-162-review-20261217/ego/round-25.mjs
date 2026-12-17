import {task,p,site,shot,gate,view,probe} from './common.mjs'
await gate()
for (const code of ['RD_ALKALINE','RD_SCALE','RD_MINERAL','RD_ANTIBACT','RD_RO_PROTECT','RD_SOAK','RD_DROP_PREC','RD_FILTER_EFF']){
 await p.goto(site+'/?check162='+code+'#/panelx/list/'+code)
 await p.waitForFunction(()=>document.querySelectorAll('.record-basics .rs-label').length===8&&document.body.innerText.includes('YINJIA-MES·测试库')&&!document.querySelector('.el-loading-mask'),undefined,{timeout:5200}).catch(()=>{})
 await gate()
 await p.snapshot()
 console.log(code,await p.evaluate(()=>[document.title.split(' ·')[0],[...document.querySelectorAll('.record-basics .rs-label')].map(t=>t.innerText).join(','),document.querySelector('.record-basics .rs-sample-num')?.innerText,document.querySelectorAll('.record-basics .rs-t tbody tr:nth-child(4) td').length-1,document.querySelectorAll('.el-message--error').length]))
}
console.log((await p.snapshot({scope:'full_page'})).split('\n').filter(s=>/字段编辑|字段管理|增加样品列/.test(s)).slice(-8))
await shot('record-label','.record-basics .rs-sectionbar')
