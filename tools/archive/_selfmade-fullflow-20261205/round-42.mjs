// round-42: 探表尾结构（检验结论/处理意见 的 select 位置）
const task = await taskSpace('selfmade-fullflow-20261205')
const page = task.page('p1')
const out = (o) => console.log(JSON.stringify(o, null, 2))
await page.goto('http://localhost:5173/#/panelx/list/QC_SELF_INSP_REC?docNo=ZZJY-2026-12-0003', { timeout: 60000 })
await page.waitForTimeout(4500)
out({
  foot: await page.evaluate(() => {
    const t = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
    const rows = [...document.querySelectorAll('.qr-foot-table tr')]
    return rows.map((tr, i) => ({
      i,
      cells: [...tr.querySelectorAll('td, th')].map((td, j) => ({ j, cls: td.className, text: t(td).slice(0, 40), sels: td.querySelectorAll('.el-select').length })),
    }))
  }),
  selects: await page.evaluate(() => [...document.querySelectorAll('.qr-foot-table .el-select')].map((s) => (s.parentElement || {}).className || '')),
})
task.finish({ keep: [] })
