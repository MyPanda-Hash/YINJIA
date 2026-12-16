const task=await useTaskSpace('12月15日现场清单本机验收-20261216-2130')
const page=task.page('p2')
import {openSheet} from './mount.mjs'
console.log(await openSheet(page,'RD_APPROVAL'))
console.log((await page.snapshot()).split('\n').filter(s=>/立项背景|项目开发目标|滤芯|as-fill|项目名称/.test(s)).slice(-10))
console.log(await page.evaluate(()=>[...document.querySelectorAll('#rd-verify .as-row')].map(x=>[x.querySelector('.as-name')?.innerText,x.offsetHeight,x.querySelector('textarea')?.maxLength])))
