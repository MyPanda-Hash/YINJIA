// gen9:产能实测文档(N 行 = N 款货;每行规格不同,避免被新的「名称+规格+单位」合并键并成一行)
import { writeFileSync } from 'node:fs'
import { shipNoteHtml } from 'file:///D:/YINJIA-main/frontend/src/business/shipNote.js'

const doc = { 单据编号: 'XSCK-20261202-00007', 单据日期: '2026-12-02', 客户编码: 'B-58', 客户: '广州佳贝尔环保有限公司' }
const mk = (i) => ({
  存货编码: `T-${100 + i}`,
  存货名称: 'A级烧结炭棒/滤芯',
  规格型号: '48*25*' + (200 + i),      // 每行规格不同 ⇒ 各自成行
  计量单位: '支',
  数量: 100 + i,
  批次号: 'PC0000',
  源单编号: 'LZW-20261101-0' + ((i % 9) + 1),
  源单行号: String(i + 1),
})
const wrap = (body) => '<!doctype html><html><head><meta charset="utf-8"><title>t</title>'
  + '<style>html,body{margin:0;background:#fff}</style></head><body>' + body + '</body></html>'
const out = 'D:/YINJIA-main/_scratch/shipnote-paper-20261203/'
for (const n of [11, 12, 13, 14]) {
  const lines = Array.from({ length: n }, (_, i) => mk(i))
  writeFileSync(out + `doc-n${n}.html`, wrap(shipNoteHtml(doc, lines)), 'utf8')
}
console.log('ok: doc-n{11,12,13,14}.html')
