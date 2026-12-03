// round-18: 重新打开刚保存的 JYSJ-2026-12-0005,确认 8 行明细已落库、网页能看全,截图 + 打印 PDF
import fs from 'node:fs'

const OUT = 'D:/workspace/yinjia/_scratch/ego-qc-rec-print-20261203'
const task = await taskSpace('qc-insp-rec-print-20261203')
const page = task.page('p1')

await page.goto('http://localhost:5173/', { timeout: 60000 })
await page.waitForTimeout(1200)
await page.evaluate(async () => {
  const r = await fetch('/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userName: 'admin', password: '123456', factory: 'YJ_TEST' }),
  })
  const j = await r.json()
  localStorage.setItem('mes_token', j.data.token)
  localStorage.setItem('mes_user', JSON.stringify(j.data.user))
  localStorage.setItem('mes_factory', JSON.stringify({ code: 'YJ_TEST', name: 'YINJIA-MES·测试库' }))
})
await page.goto('http://localhost:5173/#/dashboard', { timeout: 60000 })
await page.waitForTimeout(700)
await page.reload()
await page.waitForTimeout(4500)
await page.goto('http://localhost:5173/#/panelx/list/QC_INSP_REC', { timeout: 60000 })
await page.waitForTimeout(7000)

const info = await page.evaluate(() => {
  const sheet = document.querySelector('.qc-rec-sheet')
  const rows = [...sheet.querySelectorAll('.qr-table tbody tr')]
  const head = (sheet.querySelector('.qr-head-table')?.innerText || '').replace(/\s+/g, ' ')
  return {
    side: (document.querySelector('.approval-side')?.innerText || '').replace(/\s+/g, ' ').slice(0, 70),
    head: head.slice(0, 180),
    rowCount: rows.length,
    rows: rows.map((tr) => {
      const td = tr.querySelector('td.c-method')
      const ta = td?.querySelector('textarea')
      const inp = td?.querySelector('input')
      const std = tr.querySelector('td.c-std textarea') || tr.querySelector('td.c-std .qr-cell-text')
      return {
        item: (tr.querySelector('td.c-item')?.innerText || '').replace(/\s+/g, ' ').trim(),
        methodTag: ta ? 'TEXTAREA' : (inp ? 'INPUT' : 'SPAN'),
        methodLen: (ta || inp || td?.querySelector('.qr-cell-text'))?.value?.length ?? (td?.querySelector('.qr-cell-text')?.textContent || '').length,
        full: ta ? ta.scrollHeight === ta.clientHeight : null,
        stdLen: (std?.value ?? std?.textContent ?? '').length,
        rowH: Math.round(tr.getBoundingClientRect().height),
      }
    }),
  }
})
console.log('RECORD', JSON.stringify(info, null, 2))

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: OUT + '/demo-record-screen.png', fullPage: true })

// 打印一份 PDF 看看纸面(不改数据)
await page.evaluate(() => document.body.classList.add('approval-printing'))
await page.waitForTimeout(1000)
const pdf = await page.cdp('Page.printToPDF', {
  printBackground: true,
  preferCSSPageSize: true,
  marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0,
})
fs.writeFileSync(OUT + '/demo-record-print.pdf', Buffer.from(pdf.data, 'base64'))
const txt = fs.readFileSync(OUT + '/demo-record-print.pdf').toString('latin1')
console.log('PDF pages', (txt.match(/\/Type\s*\/Page[^s]/g) || []).length)
await page.evaluate(() => document.body.classList.remove('approval-printing'))

await task.finish({ keep: [] })
