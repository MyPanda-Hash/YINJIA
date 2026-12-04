// gen10:真单「有赠品」出纸 —— XSCK-20261128-00016
import { readFileSync, writeFileSync } from 'node:fs'
import { shipNoteHtml, shipNoteRows, shipNoteTotal } from 'file:///D:/YINJIA-main/frontend/src/business/shipNote.js'

const j = JSON.parse(readFileSync('C:/Users/Lenovo/ego/shipnote-paper-20261203/doc-gift.json', 'utf8'))
const rows = shipNoteRows(j.lines, j.doc)
console.log('明细行 =', j.lines.length, '⇒ 纸面行 =', rows.length, '合计 =', shipNoteTotal(rows))
console.table(rows)

const body = shipNoteHtml(j.doc, j.lines)
const html = '<!doctype html><html><head><meta charset="utf-8"><title>出货单-有赠品</title>'
  + '<style>html,body{margin:0;background:#fff}</style></head><body>' + body + '</body></html>'
writeFileSync('D:/YINJIA-main/_scratch/shipnote-paper-20261203/doc-gift.html', html, 'utf8')
console.log('written doc-gift.html')
