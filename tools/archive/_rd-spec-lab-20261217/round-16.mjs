const task = await useTaskSpace('pick-main-material-20261104-rd-20261217-1410')
const page = task.page('p1')
import {fileURLToPath} from 'node:url'
await page.click('loc=role:link[name*="NSF 53"]')
await page.waitForSelector('#pane-detail .el-link')
const down=page.waitForEvent('download',{timeout:5000})
await page.click('loc=role:button[name="导出 Excel"]')
const file=await down
console.log(file.suggestedFilename())
await file.saveAs(fileURLToPath(new URL('water.xlsx',import.meta.url)))
await page.click('loc=role:link[name="SW-2026-10-0003"]')
await page.waitForFunction(()=>document.querySelector('.sheet-scroll')?.innerText.includes('SW-2026-10-0003'),undefined,{timeout:4400}).catch(()=>{})
console.log(await page.evaluate(()=>[location.hash,document.querySelector('.sheet-scroll')?.innerText.slice(0,130),document.querySelector('.as-side-pager')?.innerText,document.querySelector('.el-message')?.innerText]))
console.log((await page.snapshot()).split('\n').filter(l=>/SW-2026|1500|汇总表/.test(l)).slice(-7))
