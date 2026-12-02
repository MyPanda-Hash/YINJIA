// gen7:真单(同名称同规格、两个编码)按新合并键出纸 —— 期待 5 条明细并成 4 行
import { readFileSync, writeFileSync } from 'node:fs'
import { shipNoteHtml, shipNoteRows, shipNoteTotal } from 'file:///D:/YINJIA-main/frontend/src/business/shipNote.js'

const j = JSON.parse(readFileSync('C:/Users/Lenovo/ego/shipnote-paper-20261203/doc-crosscode.json', 'utf8'))
const rows = shipNoteRows(j.lines, j.doc)
console.log('明细行 =', j.lines.length, '⇒ 纸面行 =', rows.length, '合计 =', shipNoteTotal(rows))
console.log(JSON.stringify(rows, null, 2))

const body = shipNoteHtml(j.doc, j.lines)
const html = '<!doctype html><html><head><meta charset="utf-8"><title>出货单-跨编码合并</title>'
  + '<style>html,body{margin:0;background:#fff}</style></head><body>' + body + '</body></html>'
writeFileSync('D:/YINJIA-main/_scratch/shipnote-paper-20261203/doc-crosscode.html', html, 'utf8')
console.log('written doc-crosscode.html')
