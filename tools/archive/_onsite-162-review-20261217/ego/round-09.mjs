import {task,p,site,shot,gate,view,probe} from './common.mjs'
for (const code of ['QC_SCY','QC_BHG','QC_SCP']){
 await view('panelx/list/'+code,'.as-panel-'+code)
 const sel='.as-panel-'+code
 await p.waitForFunction(sel=>document.querySelector(sel+' .q-section')&&document.querySelector('.dsr-grid tr.active'),sel,{timeout:4000}).catch(()=>{})
 const facts=await p.evaluate(sel=>{
 const el=document.querySelector(sel)
 return {current:document.querySelector('.dsr-grid tr.active .dsr-tag')?.innerText,sections:[...el.querySelectorAll('.q-section')].map(r=>[r.innerText.split('\n')[0],r.querySelector('.q-sign-input input')?.value==='',r.querySelectorAll('.q-sign-date input').length,[...r.querySelectorAll('.q-sign-date input')].every(i=>!i.value)]),dept:[...el.querySelectorAll('.q-dept-sign')].map(x=>[x.querySelectorAll('input').length,x.querySelectorAll('input:disabled').length]),pick:el.querySelectorAll('.as-ref-ctl[title="选生产工单"]').length}
 },sel)
 console.log(code,facts)
 if(code==='QC_BHG'&&facts.sections.every(x=>x[1]&&x[3]))await shot('quality-date',sel+' .q-section .q-sign-date')
 if(code==='QC_SCY'&&facts.pick){
 await p.snapshot()
 await p.click(sel+' .as-ref-ctl[title="选生产工单"] >> nth=0')
 await p.waitForFunction(()=>document.querySelectorAll('.el-dialog .el-table__row').length>0,undefined,{timeout:6000})
 console.log('工单行',await p.evaluate(()=>document.querySelectorAll('.el-dialog .el-table__row').length))
 await p.snapshot()
 await p.click('loc=role:button[name="取消"]')
 await p.waitForFunction(()=>![...document.querySelectorAll('.el-dialog')].some(e=>e.offsetWidth))
 }
}
await view('panelx/list/QC_INSP_REQ','.rsp-page-tab')
for(const category of ['超滤','T筒']){
 await p.snapshot()
 await p.click('text="'+category+'"')
 await p.waitForFunction(t=>document.querySelector('.rsp-page-tab.active')?.innerText===t&&document.body.innerText.includes(t+'检验要求'),category,{timeout:6000})
 console.log('PASS',category,'表头与激活页一致')
}
await shot('category','.rsp-pages')
