const task=await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page=task.page('p2')
import {screenshot,openSheet} from './mount.mjs'
const head={产品主要性能:'长文本应当自动换行并保留签名栏。'.repeat(45),detail:{items:['尺寸','初始黑水测试','浸泡黑水及颗粒物','炭棒尺寸'].map((k,i)=>({表区:'检验要求',检验项目:[1,2].includes(i)?'黑水及颗粒物测试':k,检验子项:[1,2].includes(i)?k:'',检验要求:'第'+(i+1)+'项'}))}}
for (const editable of [true,false]) {
  console.log(await openSheet(page,'RD_SPEC_DOC',head,editable))
  if(editable)await page.waitForFunction(()=>document.querySelector('#rd-verify .rsp-cover-block').offsetHeight>1300,undefined,{timeout:2200})
  console.log(await page.evaluate(()=>{
    const scope=document.getElementById('rd-verify')
    const e=scope.querySelector('.rsp-cover-page')
    const sign=scope.querySelector('.rsp-sign-t')
    return {cover:e.offsetHeight,signTop:sign.offsetTop,signEnd:sign.getBoundingClientRect().bottom-e.getBoundingClientRect().top,tabs:[...scope.querySelectorAll('.rsp-pages>*')].map(i=>[i.innerText,i.className])}
  }))
}
console.log((await page.snapshot()).split('\n').filter(t=>t.includes('检验项目及标准')).slice(-3))
