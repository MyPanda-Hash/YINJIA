import {task,p,site,shot,gate,view,probe} from './common.mjs'
await gate()
await p.snapshot({scope:'full_page'})
await p.click('text="字段编辑"')
await p.waitForSelector('.record-groups')
console.log(await p.evaluate(()=>[document.querySelector('.record-groups input')?.outerHTML.slice(0,103),[...document.querySelectorAll('.record-groups input')].map(i=>[i.value.length,i.disabled,i.readOnly,i.placeholder.slice(0,26)])]))
console.log((await p.snapshot()).split('\n').filter(l=>/父表头|取消|不保存/.test(l)).slice(-6))
await shot('parent-header','.record-groups',225,620)
