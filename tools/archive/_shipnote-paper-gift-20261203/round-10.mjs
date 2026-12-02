// round-10:取「同物料 6 条明细」的真单(XSCK-20261010-00003)描述符,存 JSON 给离线出纸
import { writeFileSync } from 'node:fs'
const task = await taskSpace('shipnote-paper-20261203')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/SALE_OUT', { timeout: 40000 })
await page.waitForTimeout(2500)
const out = await page.evaluate(async (no) => {
  const token = localStorage.getItem('mes_token')
  const r = await fetch('/api/px/getFormDescriptor?panelCode=SALE_OUT&code=' + encodeURIComponent(no), {
    headers: { Authorization: 'Bearer ' + token, 'Accept-Language': 'zh-CN' },
  })
  const j = await r.json()
  const body = j?.data ?? j?.result ?? j
  const doc = body?.data || {}
  const detail = body?.detailData || {}
  const key = Object.keys(detail)[0]
  return { http: r.status, docNo: doc['单据编号'], lineCount: ((key ? detail[key] : []) || []).length, doc, lines: (key ? detail[key] : []) || [] }
}, 'XSCK-20261010-00003')
writeFileSync('C:/Users/Lenovo/ego/shipnote-paper-20261203/doc-6lines.json', JSON.stringify(out, null, 2), 'utf8')
console.log('http=', out.http, 'docNo=', out.docNo, 'lines=', out.lineCount)
console.log(JSON.stringify(out.lines.map((l) => ({ 编码: l['存货编码'], 数量: l['数量'], 批号: l['批次号'] ?? l['批号'], 仓库: l['仓库'], 仓位: l['仓位名称'] })), null, 2))
await task.finish({ keep: [] })
