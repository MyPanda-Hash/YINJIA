// render-three.mjs — 用**真载荷 + 真 buildSlipPayload** 让打印代理落三张 PDF
//   其他领料单 / 生产退料单 / 其他退料单 各一张,验「纸上订单号右边那一列是不是物料编码」。
//   前置:① 8090 在跑(脚本 fetch-payloads.ps1 取回 payload-*.json)
//         ② 代理在跑:powershell -NoProfile -File print-agent.ps1 -Mode Pdf -Port 18799 -PdfDir <out>
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const DIR = 'D:/YINJIA-main/tools/archive/_slip-material-code-20261203'
const AGENT = 'http://127.0.0.1:18799/print'
const { buildSlipPayload, typeOfKind, titleOfKind } = await import(
  pathToFileURL('D:/YINJIA-main/frontend/src/business/slipPrint.js').href)

const KINDS = ['OTHER_PICK', 'MAT_RET', 'OTHER_RET']
const out = []
for (const kind of KINDS) {
  const data = JSON.parse(readFileSync(`${DIR}/payload-${kind}.json`, 'utf8'))
  const payload = buildSlipPayload({ kind, docNo: data['单据编号'], data, today: '2026-12-03' })
  const job = { ...payload, 类型: typeOfKind(kind), 标题: titleOfKind(kind), 来源: 'verify-material-code' }
  const r = await fetch(AGENT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(job),
  })
  const res = await r.json()
  const rows = Array.isArray(job['明细']) ? job['明细'] : []
  out.push({
    kind,
    标题: job['标题'],
    领料单号: job['领料单号'],
    订单号: job['工单号'] ? `${job['工单号']}#${job['工单行号'] || ''}` : '',
    行数: rows.length,
    每行物料编码: rows.map((x) => x['物料编码'] || '(空)'),
    pdf: res.pdfPath || '',
    ok: !!res.ok,
  })
  console.log(`${kind} -> ${res.ok ? 'OK' : 'FAIL'}  ${res.pdfPath || res.error || ''}`)
}
writeFileSync(`${DIR}/render-three.out.json`, JSON.stringify(out, null, 2), 'utf8')
console.log(JSON.stringify(out, null, 2))
