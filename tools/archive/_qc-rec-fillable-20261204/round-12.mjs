// round-12: 真打印(Page.printToPDF,走 @media print) → 检查纸上没有「点击填写」占位符、控件不上纸
import fs from 'node:fs'
const OUT = 'D:/workspace/yinjia/_scratch/ego-selinsp-fill-20261204'
const task = await taskSpace('selinsp-fill-20261204')
const page = task.page('p1')

await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC?docNo=ZZJY-2026-12-0002', { timeout: 60000 })
await page.waitForTimeout(8000)
await page.evaluate(() => document.body.classList.add('approval-printing'))
await page.waitForTimeout(700)
const pdf = await page.cdp('Page.printToPDF', { printBackground: true, preferCSSPageSize: true })
fs.writeFileSync(OUT + '/round-12-print.pdf', Buffer.from(pdf.data, 'base64'))
await page.evaluate(() => document.body.classList.remove('approval-printing'))
console.log('PDF bytes', fs.statSync(OUT + '/round-12-print.pdf').size)
await page.screenshot({ path: OUT + '/round-12-printemu.png', fullPage: false })
console.log('DONE')
