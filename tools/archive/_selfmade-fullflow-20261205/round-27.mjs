// round-27: 探当前页（记录纸面表尾结构）
const task = await taskSpace('selfmade-fullflow-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))
out({ now: await page.evaluate(() => ({ hash: location.hash })) })
await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC?docNo=ZZJY-2026-12-0002', { timeout: 60000 })
await page.waitForTimeout(4500)
out({
  st: await page.evaluate(() => {
    const t = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
    const sheet = document.querySelector('.qc-rec-sheet')
    const tables = [...document.querySelectorAll('.qc-rec-sheet table')].map((tb) => tb.className)
    const sels = [...document.querySelectorAll('.qc-rec-sheet .el-select')].map((s) => ({
      cls: s.parentElement?.className || '',
      text: t(s),
      ph: (s.querySelector('input') || {}).placeholder || '',
    }))
    return {
      hasSheet: !!sheet,
      tables,
      sels,
      bodyTail: (document.body.innerText || '').slice(-200),
    }
  }),
})
task.finish({ keep: [] })
