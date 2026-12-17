const task = await useTaskSpace('pick-main-material-20261104-rd-20261217-1410')
const page = task.page('p1')
import { login } from './common.mjs'
await login(page)
await page.goto('http://localhost:5173/#/panelx/list/RD_PROD_INFO?docNo=PI-2026-11-0012')
await page.waitForSelector('.as-side-btns')
console.log((await page.snapshot()).split('\n').filter(l=>/PI-2026|分发责任人|改责任人|C-98|已归档/.test(l)).slice(-12))
console.log(await page.evaluate(()=>document.querySelector('.as-side-btns')?.innerText))
