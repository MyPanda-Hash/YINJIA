const task = await useTaskSpace('pick-main-material-20261104-rd-20261217-1410')
const page = task.page('p1')
import {fileURLToPath} from 'node:url'
await page.click('#pane-doc .el-table__body tr:last-child .el-checkbox')
console.log((await page.snapshot()).split('\n').filter(l=>/清除选择|导出所选/.test(l)))
const down=page.waitForEvent('download',{timeout:7500})
await page.click('loc=role:button[name*="导出所选"]')
const file=await down
console.log(file.suggestedFilename())
await file.saveAs(fileURLToPath(new URL('test.xlsx',import.meta.url)))
await page.click('loc=role:link[name="DT-2026-11-0002"]')
await page.waitForFunction(()=>document.querySelector('.approval-side')?.innerText.includes('审批中')&&document.querySelector('.as-side-pager')?.innerText.includes('1/1'),undefined,{timeout:4500}).catch(()=>{})
console.log(await page.evaluate(()=>[location.hash,document.querySelector('.as-side-pager')?.innerText,document.querySelector('.sheet-scroll')?.innerText.includes('初始阻垢率'),document.querySelector('.approval-side')?.innerText.slice(0,78)]))
