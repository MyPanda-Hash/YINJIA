// gen5:用真描述符(6 条同物料明细)出一张纸,验证「6 行 → 1 行」
import { readFileSync, writeFileSync } from 'node:fs'
import { shipNoteHtml, shipNoteRows } from 'file:///D:/YINJIA-main/frontend/src/business/shipNote.js'

const j = JSON.parse(readFileSync('C:/Users/Lenovo/ego/shipnote-paper-20261203/doc-6lines.json', 'utf8'))
const rows = shipNoteRows(j.lines, j.doc)
console.log('明细行 =', j.lines.length, '⇒ 纸面行 =', rows.length, JSON.stringify(rows, null, 2))

const body = shipNoteHtml(j.doc, j.lines)
const html = '<!doctype html><html><head><meta charset="utf-8"><title>出货单-6行合1行</title>'
  + '<style>html,body{margin:0;background:#fff}</style></head><body>' + body + '</body></html>'
writeFileSync('D:/YINJIA-main/_scratch/shipnote-paper-20261203/doc-6to1.html', html, 'utf8')
console.log('written doc-6to1.html')
