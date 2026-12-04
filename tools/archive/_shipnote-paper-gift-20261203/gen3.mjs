// gen3:按行数生成 doc-N.html(每行一个物料),用于实测「一张纸最多印几行」
import { writeFileSync } from 'node:fs'
import { shipNoteHtml } from 'file:///D:/YINJIA-main/frontend/src/business/shipNote.js'

const doc = { 单据编号: 'XSCK-20261202-00007', 单据日期: '2026-12-02', 客户编码: 'B-58', 客户: '广州佳贝尔环保有限公司' }
const mk = (i, gift) => ({
  存货编码: `T-${100 + i}`, 存货名称: 'A级烧结炭棒/滤芯', 规格型号: '48*25*264.5', 计量单位: '支',
  数量: gift ? 5 : 100 + i, 批次号: 'PC0000', 源单编号: `LZW-20261101-0${(i % 9) + 1}`, 源单行号: gift ? '0' : String(i + 1),
})
const wrap = (body) => '<!doctype html><html><head><meta charset="utf-8"><title>t</title>'
  + '<style>html,body{margin:0;background:#fff}</style></head><body>' + body + '</body></html>'
const out = 'D:/YINJIA-main/_scratch/shipnote-paper-20261203/'
for (const n of [1, 3, 6, 8, 10, 12, 14]) {
  const lines = Array.from({ length: n }, (_, i) => mk(i, false))
  writeFileSync(out + `doc-${n}.html`, wrap(shipNoteHtml(doc, lines)), 'utf8')
}
console.log('ok: doc-{1,3,6,8,10,12,14}.html')
