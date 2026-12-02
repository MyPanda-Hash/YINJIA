// round-13:取真单 XSCK-20261126-00009(同名称同规格、两个编码 A-32-31/A-32-33)的描述符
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
  return { http: r.status, docNo: doc['单据编号'], doc, lines: (key ? detail[key] : []) || [] }
}, 'XSCK-20261126-00009')
writeFileSync('C:/Users/Lenovo/ego/shipnote-paper-20261203/doc-crosscode.json', JSON.stringify(out, null, 2), 'utf8')
console.log('http=', out.http, 'docNo=', out.docNo, 'lines=', out.lines.length)
console.log(JSON.stringify(out.lines.map((l) => ({ 编码: l['存货编码'], 名称: l['存货名称'], 规格: l['规格型号'], 数量: l['数量'] })), null, 2))
await task.finish({ keep: [] })
