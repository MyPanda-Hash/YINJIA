// print-audit-23: 检验报告 长检测结果/长检验方法 屏幕+打印复测
import fs from 'node:fs'
const OUT = 'D:/workspace/yinjia/_scratch/print-audit-20261207'
const LONG_RES = '铝:0.95 ppb 铁:0.85 ppb 锰:0.12 ppb 铜:0.03 ppb 锌:0.07 ppb 砷:0.01 ppb 镉:0.005 ppb 铅:0.01 ppb 银:0.002 ppb 镍:0.004 ppb 铬:0.006 ppb'
const LONG_METHOD = '称取1g测试样品，倒入100ml超纯水，玻璃棒搅拌5分钟至完全溶解，用45um针式过滤器过滤后直接进ICP。需做空白对照，同时做加标回收，回收率应在90%~110%之间。'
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
await page.goto('http://localhost:5173/#/panelx/list/QC_INSP_REC', { timeout: 60000 })
await page.waitForTimeout(6500)

const setOut = await page.evaluate(([res, method]) => {
  const tr = document.querySelector('.qr-table tbody tr')
  if (!tr) return { ok: false }
  const resTa = tr.querySelector('td.c-res textarea')
  const methTa = tr.querySelector('td.c-method textarea')
  const setVal = (el, v) => {
    if (!el) return false
    el.value = v
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  }
  const a = setVal(resTa, res)
  const b = setVal(methTa, method)
  return { ok: a || b, hasRes: !!resTa, hasMethod: !!methTa }
}, [LONG_RES, LONG_METHOD])
await page.waitForTimeout(900)
const geom = await page.evaluate(() => {
  const tr = document.querySelector('.qr-table tbody tr')
  const tds = [...tr.querySelectorAll('td')]
  const resTd = tr.querySelector('td.c-res')
  const ta = resTd?.querySelector('textarea')
  const mtd = tr.querySelector('td.c-method')
  const mta = mtd?.querySelector('textarea')
  const info = (el) => el ? { h: Math.round(el.getBoundingClientRect().height), sh: el.scrollHeight, ch: el.clientHeight, w: Math.round(el.getBoundingClientRect().width) } : null
  return {
    set: true,
    resVal: ta?.value?.slice(0, 30),
    resValLen: ta?.value?.length,
    resTd: info(resTd), resTa: info(ta),
    methodValLen: mta?.value?.length, methodTd: info(mtd), methodTa: info(mta),
    row: info(tr),
    resCells: tr.querySelectorAll('td.c-res').length,
    tableW: Math.round(document.querySelector('.qr-table').getBoundingClientRect().width),
  }
})
console.log('SET', JSON.stringify(setOut)); console.log('GEOM', JSON.stringify(geom))
await page.screenshot({ path: `${OUT}/qc-rec-long-screen.png`, fullPage: false })

// 打印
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
fs.writeFileSync(`${OUT}/qc-rec-long.pdf`, Buffer.from(pdf.data, 'base64'))
const txt = Buffer.from(pdf.data, 'base64').toString('latin1')
console.log('PAGES', (txt.match(/\/Type\s*\/Page[^s]/g) || []).length)
await page.cdp('Emulation.setEmulatedMedia', { media: '' })
await page.evaluate(() => document.body.classList.remove('approval-printing', 'doc-printing'))
await task.finish({ keep: [] })
