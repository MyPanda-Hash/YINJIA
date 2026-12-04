// round-11: 来料记录(incoming)没被改坏 + 打印时占位符/控件不上纸
const OUT = 'D:/workspace/yinjia/_scratch/ego-selinsp-fill-20261204'
const task = await taskSpace('selinsp-fill-20261204')
const page = task.page('p1')

// ① 来料记录 QC_INSP_REC
await page.goto('http://localhost:5173/#/panelx/list/QC_INSP_REC?docNo=JYSJ-2026-11-0004', { timeout: 60000 })
await page.waitForTimeout(8000)
console.log('INCOMING', JSON.stringify(await page.evaluate(() => {
  const sheet = document.querySelector('.qc-rec-sheet')
  if (!sheet) return { ok: false }
  const rows = [...sheet.querySelectorAll('.qr-head-table tbody tr')].map((tr) => ({
    labels: [...tr.querySelectorAll('th')].map((th) => (th.innerText || '').replace(/\s+/g, ' ').trim()),
    cells: [...tr.querySelectorAll('td')].map((td) => ({
      cls: td.className,
      input: !!td.querySelector('input'),
      ph: td.querySelector('input')?.placeholder || '',
      text: (td.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 20),
    })),
  }))
  return { ok: true, rows }
}), null, 1))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) {}
await page.screenshot({ path: OUT + '/round-11-incoming.png', fullPage: false })

// ② 自制记录打印态:控件必须隐藏、文字层显示（占位符不能上纸）
await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC?docNo=ZZJY-2026-12-0002', { timeout: 60000 })
await page.waitForTimeout(8000)
const printState = await page.evaluate(() => {
  document.body.classList.add('approval-printing')
  const td = document.querySelector('.qc-rec-sheet .qr-head-table tbody tr:nth-child(4) td:nth-child(2)')
  const inp = td.querySelector('input')
  const ctl = td.querySelector('.qr-cell-input')
  const layer = td.querySelector('.qr-print-only')
  return {
    inputVisible: !!inp && getComputedStyle(inp.closest('.el-input') || inp).display !== 'none',
    ctlDisplay: ctl ? getComputedStyle(ctl).display : null,
    printLayerDisplay: layer ? getComputedStyle(layer).display : null,
  }
})
await page.waitForTimeout(300)
await page.screenshot({ path: OUT + '/round-11-print-mode.png', fullPage: false })
await page.evaluate(() => document.body.classList.remove('approval-printing'))
console.log('PRINT_STATE', JSON.stringify(printState))
console.log('DONE')
