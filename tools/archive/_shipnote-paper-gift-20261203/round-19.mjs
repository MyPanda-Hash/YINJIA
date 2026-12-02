// round-19:取真单 XSCK-20261128-00016(东莞优尼雅)的描述符 —— D-01-21 有 3 条销售行 + 1 条赠品行,
// D-01-70 有 1 条销售行 + 1 条赠品行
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
}, 'XSCK-20261128-00016')
writeFileSync('C:/Users/Lenovo/ego/shipnote-paper-20261203/doc-gift.json', JSON.stringify(out, null, 2), 'utf8')
console.log('http=', out.http, 'docNo=', out.docNo, 'lines=', out.lines.length)
console.log(JSON.stringify(out.lines.map((l) => ({ 编码: l['存货编码'], 数量: l['数量'], 售价: l['售价'], 金额: l['销售金额'], 行号: l['销售订单行号'], 赠品: l['是否赠品'] })), null, 2))
await task.finish({ keep: [] })
