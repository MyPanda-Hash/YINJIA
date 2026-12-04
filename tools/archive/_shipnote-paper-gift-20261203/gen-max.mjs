// 服务器上「明细最多」的那张单 —— 取描述符、按出货单口径出纸(验证 10 行能否一张打完)
import { readFileSync, writeFileSync } from 'node:fs'
import { shipNoteHtml, shipNoteRows, shipNoteTotal } from 'file:///D:/YINJIA-main/frontend/src/business/shipNote.js'

const BASE = 'http://36.140.66.163:8090'
const DOC = process.argv[2] || 'XSCK-20250604-00006'
const login = await fetch(BASE + '/api/auth/login', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ userName: 'admin', password: '123456' }),
}).then((r) => r.json())
const H = { Authorization: 'Bearer ' + login.data.token }
const j = await fetch(`${BASE}/api/px/getFormDescriptor?panelCode=SALE_OUT&code=${encodeURIComponent(DOC)}`, { headers: H }).then((r) => r.json())
const body = j?.data ?? j
const doc = body?.data || {}
const detail = body?.detailData || {}
const key = Object.keys(detail)[0]
const lines = (key ? detail[key] : []) || []
const rows = shipNoteRows(lines, doc)
console.log(DOC, '明细行 =', lines.length, '⇒ 纸面行 =', rows.length, '合计 =', shipNoteTotal(rows))
console.log(rows.map((r) => `${r['产品编码']} ${r['产品种类']} ${r['产品整体规格']} × ${r['数量']} ${r['单位']} | ${r['订单编号']} | ${r['备注']}`).join('\n'))

const html = '<!doctype html><html><head><meta charset="utf-8"><title>出货单-' + DOC + '</title>'
  + '<style>html,body{margin:0;background:#fff}</style></head><body>' + shipNoteHtml(doc, lines) + '</body></html>'
writeFileSync('D:/YINJIA-main/_scratch/shipnote-paper-20261203/doc-max.html', html, 'utf8')
console.log('written doc-max.html')
