// round-35: 出厂检验报告打印 zoom 与页数关系(找一张 A4 能放下的比例)
import fs from 'node:fs'

const OUT = 'D:/workspace/yinjia/_scratch/ego-qc-paper-audit-20261204'
const task = await taskSpace('qc-paper-audit-20261204')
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
await page.waitForTimeout(4200)
await page.goto('http://localhost:5173/#/panelx/list/QC_OQC_REPORT', { timeout: 60000 })
await page.waitForTimeout(6000)
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.approval-side .as-side-btn')].find((el) => (el.textContent || '').trim() === '新增')
  if (btn) btn.click()
})
await page.waitForTimeout(4200)
const geom = await page.evaluate(() => {
  const s = document.querySelector('.oqc-sheet')
  return { w: Math.round(s.getBoundingClientRect().width), h: Math.round(s.scrollHeight) }
})
console.log('GEOM', JSON.stringify(geom))

for (const z of [1, 0.85, 0.78, 0.72, 0.66, 0.6]) {
  await page.evaluate((z) => {
    let st = document.getElementById('test-oqc-zoom')
    if (!st) { st = document.createElement('style'); st.id = 'test-oqc-zoom'; document.head.appendChild(st) }
    st.textContent = `@media print { body.approval-printing .oqc-sheet { zoom: ${z} !important; width: 100% !important; } }`
  }, z)
  await page.evaluate(() => document.body.classList.add('approval-printing'))
  await page.waitForTimeout(400)
  const pdf = await page.cdp('Page.printToPDF', { printBackground: true, preferCSSPageSize: true })
  await page.evaluate(() => document.body.classList.remove('approval-printing'))
  const txt = Buffer.from(pdf.data, 'base64').toString('latin1')
  const pages = (txt.match(/\/Type\s*\/Page[^s]/g) || []).length
  console.log('zoom', z, 'pages', pages)
}

await page.evaluate(() => document.getElementById('test-oqc-zoom')?.remove())
// 清理
await page.waitForTimeout(300)
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.approval-side .as-side-btn')].find((el) => (el.textContent || '').trim() === '删除')
  if (btn) btn.click()
})
await page.waitForTimeout(900)
await page.evaluate(() => {
  const box = document.querySelector('.el-message-box')
  const b = box && [...box.querySelectorAll('button')].find((x) => /确定|删除|确认/.test((x.textContent || '').trim()))
  if (b) b.click()
})
await page.waitForTimeout(2000)
await task.finish({ keep: [] })
