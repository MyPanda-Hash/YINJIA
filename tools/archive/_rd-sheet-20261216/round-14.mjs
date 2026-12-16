const task=await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page=task.page('p2')
import {screenshot,openSheet} from './mount.mjs'
console.log(await openSheet(page,'RD_PROD_INFO'))
console.log((await page.snapshot()).split('\n').filter(t=>t.includes('带入组装清单')))
const labelCode='xpath=//*[@id="rd-verify"]//td[normalize-space(.)="产品编号"]/following-sibling::td[1]//input'
const desc='#rd-verify .rs-autogrow textarea'
await page.fill(labelCode,'S022-3')
await page.press(labelCode,'Tab')
await page.waitForFunction(()=>document.querySelectorAll('#rd-verify .rsp-dt-wrap tbody textarea').length>=7,undefined,{timeout:4000})
const text='产品使用前先冲洗，记录每次的出水浊度和流量。'.repeat(29)
await page.fill(desc,text)
await page.waitForFunction(()=>[...document.querySelectorAll('#rd-verify .rs-autogrow textarea')].some(t=>t.offsetHeight>100))
const measure=()=>page.evaluate(()=>{
 const rows=[...document.querySelectorAll('#rd-verify .rsp-dt-wrap tbody tr')].filter(e=>e.querySelector('textarea'))
 const e=[...document.querySelectorAll('#rd-verify .rs-autogrow textarea')].find(x=>x.offsetWidth)
 const name=[...document.querySelectorAll('#rd-verify td')].find(x=>x.innerText==='产品名称'&&x.offsetHeight)?.nextElementSibling.querySelector('input')
 return {descLength:e.value.length,h:e.clientHeight,scroll:e.scrollHeight,name:name.value,items:rows.map(r=>[...r.querySelectorAll('input,textarea')].map(t=>t.value)),inputCount:rows.length}
})
console.log('edit',await measure())
await screenshot(task,page,'product-edit.png')
await page.cdp('Emulation.setEmulatedMedia',{media:'print'})
console.log('print',await measure())
await page.cdp('Emulation.setEmulatedMedia',{media:'screen'})
