// 补「系统标签型取值」的两条译名(BOM 来源那格的值)
import { readFileSync, writeFileSync } from 'node:fs'

const cfg = {
  en: {
    path: 'D:/workspace/yinjia/frontend/src/i18n/locales/en.js',
    anchor: "    '扫工单码或输工单号': 'Scan work order code or enter work order no.',",
    add: [
      "    '标准组装物料清单': 'Standard assembly BOM',",
    ],
  },
  ja: {
    path: 'D:/workspace/yinjia/frontend/src/i18n/locales/ja.js',
    anchor: "    '扫工单码或输工单号': '工単コードまたは工単番号を入力',",
    add: [
      "    '标准组装物料清单': '標準組立部品表',",
      "    '临时工单用料': '臨時作業票の材料',",
    ],
  },
}

for (const [loc, c] of Object.entries(cfg)) {
  const text = readFileSync(c.path, 'utf8')
  if (!text.includes(c.anchor)) { console.log(loc, 'ANCHOR MISSING'); continue }
  const idx = text.indexOf(c.anchor)
  const end = text.indexOf('\n', idx) + 1
  const missing = c.add.filter((line) => !text.includes(line.trim()))
  if (!missing.length) { console.log(loc, 'already'); continue }
  writeFileSync(c.path, text.slice(0, end) + missing.join('\n') + '\n' + text.slice(end), 'utf8')
  console.log(loc, 'patched', missing.length)
}
