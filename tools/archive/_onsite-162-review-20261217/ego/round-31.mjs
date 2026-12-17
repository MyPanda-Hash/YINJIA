import {task,p,site,shot,gate,view,probe} from './common.mjs'
await gate()
await p.snapshot({scope:'full_page'})
const sel='xpath=//td[normalize-space(.)="产品编号"]/following-sibling::td[1]//input'
if(!await p.evaluate(()=>[...document.querySelectorAll('td')].find(e=>e.innerText==='产品编号'&&e.offsetWidth)?.nextElementSibling.querySelector('input')?.value==='')) throw Error('需要可复用空白测试单')
await p.fill(sel,'S022-3')
await p.press(sel,'Tab')
await p.waitForFunction(()=>document.querySelectorAll('.rsp-dt-wrap tbody textarea').length>=7||document.querySelector('.el-message-box')||document.querySelector('.el-message--error'),undefined,{timeout:5000}).catch(()=>{})
console.log(await p.evaluate(()=>{
 const rows=[...document.querySelectorAll('.rsp-dt-wrap tbody tr')].filter(e=>e.querySelector('textarea'))
 const e=[...document.querySelectorAll('td')].find(e=>e.innerText==='主要性能描述'&&e.offsetWidth)?.nextElementSibling.querySelector('textarea')
 const name=[...document.querySelectorAll('td')].find(e=>e.innerText==='产品名称'&&e.offsetWidth)?.nextElementSibling.querySelector('input')
 return {nameLength:name?.value.length,items:rows.map(r=>[...r.querySelectorAll('input,textarea')].map(t=>t.value.length)),text:e?.outerHTML.slice(0,120),modal:document.querySelector('.el-message-box')?.innerText.slice(-33),msg:document.querySelector('.el-message')?.innerText.slice(0,42)}
}))
const desc='xpath=//td[normalize-space(.)="主要性能描述"]/following-sibling::td[1]//textarea'
await p.snapshot({scope:'full_page'})
await p.fill(desc,'用长文本检查换行与表格高度，观察下一行是否完整显示。'.repeat(19))
await p.waitForFunction(()=>[...document.querySelectorAll('.rs-autogrow textarea')].some(x=>x.offsetHeight>90))
console.log('长文本',await p.evaluate(()=>{const t=[...document.querySelectorAll('.rs-autogrow textarea')].find(e=>e.offsetHeight>90);return [t.value.length,t.scrollHeight,t.clientHeight,t.closest('tr')?.nextElementSibling?.getBoundingClientRect().top-t.getBoundingClientRect().bottom]}))
await shot('performance','.rs-autogrow textarea',145,651)
