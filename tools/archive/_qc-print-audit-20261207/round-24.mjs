// print-audit-24: 检验报告 5 结果列 + 出货检验(功能) 长检验方法/要求 打印
import fs from 'node:fs'
const OUT = 'D:/workspace/yinjia/_scratch/print-audit-20261207'
const LONG = '称取1g测试样品，倒入100ml超纯水，玻璃棒搅拌5分钟至完全溶解，用45um针式过滤器过滤后直接进ICP。需做空白对照，同时做加标回收，回收率应在90%~110%之间。'
const RES = '铝:0.95 ppb 铁:0.85 ppb 锰:0.12 ppb 铜:0.03 ppb 锌:0.07 ppb 砷:0.01 ppb 镉:0.005 ppb 铅:0.01 ppb 银:0.002 ppb 镍:0.004 ppb 铬:0.006 ppb'
const task = await taskSpace('print-audit-20261207')
const page = task.page('p1')
await page.goto('http://localhost:5173/', { timeout: 60000 })
await page.waitForTimeout(1200)
await page.evaluate(async () => {
  const r = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userName: 'admin', password: '123456', factory: 'YJ_TEST' }) })
  const j = await r.json()
  localStorage.setItem('mes_token', j.data.token)
  localStorage.setItem('mes_user', JSON.stringify(j.data.user))
  localStorage.setItem('mes_factory', JSON.stringify({ code: 'YJ_TEST', name: 'YINJIA-MES·测试库' }))
})
await page.goto('http://localhost:5173/#/dashboard', { timeout: 60000 })
await page.waitForTimeout(500)
await page.reload()
await page.waitForTimeout(4500)

async function printPdf(name) {
  await page.evaluate(() => { window.__printCalls = 0; window.print = () => { window.__printCalls++ } })
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('.as-side-btn, .tb-main, button, .tool-btn')]
      .find((el) => (el.textContent || '').replace(/\s+/g, '').trim() === '打印')
    if (b) b.click()
  })
  await page.waitForTimeout(1800)
  await page.cdp('Emulation.setEmulatedMedia', { media: 'print' })
  await page.waitForTimeout(600)
  const pdf = await page.cdp('Page.printToPDF', { printBackground: true, preferCSSPageSize: true })
  fs.writeFileSync(`${OUT}/${name}.pdf`, Buffer.from(pdf.data, 'base64'))
  const txt = Buffer.from(pdf.data, 'base64').toString('latin1')
  await page.cdp('Emulation.setEmulatedMedia', { media: '' })
  await page.evaluate(() => document.body.classList.remove('approval-printing', 'doc-printing'))
  return (txt.match(/\/Type\s*\/Page[^s]/g) || []).length
}

// 1) 检验报告: 结果列数=5, 每列长结果
await page.goto('http://localhost:5173/#/panelx/list/QC_INSP_REC', { timeout: 60000 })
await page.waitForTimeout(6500)
await page.evaluate(() => {
  const inst = document.querySelector('.qc-rec-sheet')?.__vueParentComponent
  if (inst?.props?.head) inst.props.head['结果列数'] = 5
})
await page.waitForTimeout(1200)
const resSet = await page.evaluate((RES) => {
  const tr = document.querySelector('.qr-table tbody tr')
  const tas = tr ? [...tr.querySelectorAll('td.c-res textarea')] : []
  tas.forEach((ta) => { ta.value = RES; ta.dispatchEvent(new Event('input', { bubbles: true })) })
  const m = tr?.querySelector('td.c-method textarea')
  if (m) { m.value = RES; m.dispatchEvent(new Event('input', { bubbles: true })) }
  return { resCols: tas.length }
}, RES)
await page.waitForTimeout(900)
console.log('REC', JSON.stringify(resSet), 'pages', await printPdf('qc-rec-5col-long'))
await page.screenshot({ path: `${OUT}/qc-rec-5col-screen.png`, fullPage: false })

// 2) 出货检验(功能): 长检验方法/检验要求
await page.goto('http://localhost:5173/#/panelx/list/QC_PROC_INSP', { timeout: 60000 })
await page.waitForTimeout(6500)
const procSet = await page.evaluate((LONG) => {
  const row = document.querySelector('.qr-table tbody tr')
  const tas = row ? [...row.querySelectorAll('textarea')] : []
  tas.forEach((ta, i) => { if (i < 2) { ta.value = LONG; ta.dispatchEvent(new Event('input', { bubbles: true })) } })
  return { tas: tas.length }
}, LONG)
await page.waitForTimeout(900)
console.log('PROC', JSON.stringify(procSet), 'pages', await printPdf('qc-proc-long'))
await page.screenshot({ path: `${OUT}/qc-proc-long-screen.png`, fullPage: false })
await task.finish({ keep: [] })
