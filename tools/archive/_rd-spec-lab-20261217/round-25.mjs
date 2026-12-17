const task = await useTaskSpace('pick-main-material-20261104-rd-20261217-1410')
const page = task.page('p1')
import {shot} from './common.mjs'
await page.click('loc=role:button[name="追加选中项(2)"]')
await page.waitForSelector('.lib-group',{state:'hidden'})
console.log(await page.evaluate(()=>[...document.querySelectorAll('#spec-check tr.rsp-design')].filter(e=>e.offsetWidth&&e.querySelector('textarea')).map(e=>[e.querySelector('.rs-op-del')?.outerHTML,[...e.querySelectorAll('textarea')].map(t=>t.value)])))
console.log((await page.snapshot()).split('\n').filter(l=>/干重|重量|尺寸|强度测试|×/.test(l)).slice(-16))
await shot(task,page,'insert','#spec-check .rsp-sheet',380)
