// round-29: 精确定位明细行的「单项判定」select
const task = await taskSpace('selfmade-fullflow-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))
await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC?docNo=ZZJY-2026-12-0002', { timeout: 60000 })
await page.waitForTimeout(4500)
out({
  probe: await page.evaluate(() => {
    const t = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
    const rows = [...document.querySelectorAll('.qr-table tbody tr')]
    const chain = (el) => {
      const out = []
      let n = el
      while (n && n !== document.body && out.length < 6) {
        out.push((n.tagName || '') + '.' + String(n.className || '').split(' ').filter(Boolean).join('.'))
        n = n.parentElement
      }
      return out
    }
    return {
      rowCount: rows.length,
      rows: rows.map((r) => ({
        html: r.innerHTML.slice(0, 300),
        sels: [...r.querySelectorAll('.el-select')].map((s) => ({ text: t(s), cls: s.className, chain: chain(s) })),
      })),
      cjudge: document.querySelectorAll('.c-judge').length,
    }
  }),
})
task.finish({ keep: [] })
