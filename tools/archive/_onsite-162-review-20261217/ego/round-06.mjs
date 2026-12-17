import {task,p,site,shot,gate,view,probe} from './common.mjs'
await gate()
console.log('选中检验单',await p.evaluate(()=>{const t=[...document.querySelectorAll('tr,.el-form-item,div')].filter(e=>e.childElementCount<3&&e.innerText?.trim()==='检验人'&&e.offsetWidth).slice(-3);return t.map(e=>[e.outerHTML.slice(0,95),e.parentNode?.className,e.nextElementSibling?.className])}))
for(const path of ['incomingSummary','selfSummary']){
 await view('qc/'+path,'.material-summary')
 const title=path==='incomingSummary'?'外部来料':'自制'
 await p.waitForFunction(title=>document.querySelector('.material-summary strong')?.innerText.includes(title)&&!!document.querySelector('.material-summary .totals'),title)
 await p.snapshot()
 await p.click('.material-summary button:text-is("查询")')
 await p.waitForSelector('.material-summary .totals')
 const stats=await p.evaluate(()=>[document.querySelector('.material-summary strong').innerText,[...document.querySelectorAll('.material-summary .totals b')].map(i=>Number(i.innerText))])
 console.log(stats)
 if(stats[1][1]!==stats[1][2]+stats[1][3])throw Error('汇总异常')
 await shot(path,'.material-summary .totals')
}
for (const [path,type] of [['assemblySpec','组装'],['materialSpec','材料']]){
 const title='来料检验规范（'+type+'）'
 await view('qc/'+path,'.sf-title')
 await p.waitForFunction(t=>document.querySelector('.sf-title')?.innerText===t,title,{timeout:6000})

 await p.snapshot()
 await p.click('loc=role:button[name="上传"]')
 await p.waitForFunction(t=>[...document.querySelectorAll('.el-dialog .el-form-item:first-child .el-form-item__content')].some(e=>e.offsetWidth&&e.innerText===t&&!e.closest('[class*="enter-active"]')),title,{timeout:6500})
 console.log('PASS',title,'上传分类')
 await p.snapshot()
 await p.click('loc=role:button[name="取消"]')
 await p.waitForFunction(()=>![...document.querySelectorAll('.el-dialog')].some(n=>n.offsetWidth))
}
