// print-audit-26: 出货检验(功能/表观) 长检验方法+要求 屏幕/打印
import fs from 'node:fs'
const OUT = 'D:/workspace/yinjia/_scratch/print-audit-20261207'
const LONG = '称取1g测试样品，倒入100ml超纯水，玻璃棒搅拌5分钟至完全溶解，用45um针式过滤器过滤后直接进ICP。需做空白对照，同时做加标回收，回收率应在90%~110%之间。'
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

for (const code of ['QC_PROC_INSP', 'QC_ASM_INSP']) {
  await page.goto(`http://localhost:5173/#/panelx/list/${code}`, { timeout: 60000 })
  await page.waitForTimeout(6500)
  const set = await page.evaluate((LONG) => {
    const tas = [...document.querySelectorAll('.qr-sheet textarea')]
    // 第 4/5 个是首行「检验方法 / 检验要求」(前两个是抬头产品型号/抽检方案,第3个检验项目)
    const targets = tas.slice(3, 5)
    targets.forEach((ta) => { ta.value = LONG; ta.dispatchEvent(new Event('input', { bubbles: true })) })
    return { total: tas.length, set: targets.length }
  }, LONG)
  await page.waitForTimeout(900)
  const geom = await page.evaluate(() => {
    const tas = [...document.querySelectorAll('.qr-sheet textarea')].slice(3, 5)
    return tas.map((t) => ({ h: Math.round(t.getBoundingClientRect().height), sh: t.scrollHeight, vlen: t.value.length }))
  })
  console.log(code, JSON.stringify(set), JSON.stringify(geom))
  await page.screenshot({ path: `${OUT}/${code}-long-screen.png`, fullPage: false })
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
  fs.writeFileSync(`${OUT}/${code}-long.pdf`, Buffer.from(pdf.data, 'base64'))
  const txt = Buffer.from(pdf.data, 'base64').toString('latin1')
  console.log(code, 'pages', (txt.match(/\/Type\s*\/Page[^s]/g) || []).length)
  await page.cdp('Emulation.setEmulatedMedia', { media: '' })
  await page.evaluate(() => document.body.classList.remove('approval-printing', 'doc-printing'))
}
await task.finish({ keep: [] })
