const task=await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page=task.page('p2')
import {screenshot,openSheet} from './mount.mjs'
const text='测试目标为连续运行后复测尺寸和流量，记录每轮数据并核对差异。'.repeat(15)
const target='#rd-verify .as-row:nth-child(6) textarea'
console.log(await page.evaluate(sel=>[document.querySelectorAll(sel).length,document.querySelector(sel)?.outerHTML.slice(0,150)],target))
await page.fill(target,text)
await page.waitForFunction(()=>document.querySelector('#rd-verify .as-row:nth-child(6)').offsetHeight>90)
const measure=()=>page.evaluate(()=>{
 const rows=[...document.querySelectorAll('#rd-verify .as-row')]
 const e=rows[5].querySelector('textarea,.as-ro-text')
 return {length:(e.value||e.innerText).length,height:e.clientHeight,scroll:e.scrollHeight,rows:rows.map(r=>r.offsetHeight),color:getComputedStyle(rows[0].querySelector('.as-name')).backgroundColor,overlap:e.getBoundingClientRect().bottom-rows[6].getBoundingClientRect().top}
})
console.log('edit',await measure())
await screenshot(task,page,'approval-edit.png')
await page.cdp('Emulation.setEmulatedMedia',{media:'print'})
console.log('print',await measure())
await page.cdp('Emulation.setEmulatedMedia',{media:'screen'})
console.log(await openSheet(page,'RD_APPROVAL',{项目开发目标:text},false))
console.log('read',await measure())
console.log(await openSheet(page,'RD_PROD_INFO'))
console.log((await page.snapshot()).split('\n').filter(s=>/产品编号|产品名称|带入组装|主要性能|直接导入/.test(s)).slice(-8))
