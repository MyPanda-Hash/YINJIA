/**
 * _promote-baseline.mjs —— 把本轮新增的 3 个字段推进「四单冻结基线」dump(2026-12-09)。
 *
 * 背景(AGENTS §2.5 + 《采购链四单字段与显示字段》§8):
 *   有意给四单加字段时,必须把 tools/archive/_dump-out/_head-fields-HSDZ_MES.md 一并推进,
 *   否则 _gen-fourdoc-restore.mjs 生成的回正脚本会把新字段当成"多出来的行"删掉。
 *   历次做法都是**在冻结 dump 里追加 FIELD 行**(不是整文件重写),保持真实 diff 只有新增行。
 *
 * 本脚本只做这一件事,并把行尾保持为 LF(Node writeFileSync 写 \n,原文件就是 LF)。
 * 用法(仓库根):node tools/archive/_qc-skip-audit-20261209/_promote-baseline.mjs
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '../../..')
const P = path.join(ROOT, 'tools/archive/_dump-out/_head-fields-HSDZ_MES.md')

/**
 * 新字段行(格式与 _DumpDocFields.java 的 FIELD 行逐列一致):
 *   FIELD \t place \t seq \t label \t col_name \t data_type \t width \t flags \t alias \t ref_panel \t
 *         ref_field \t display_field \t ref_filter \t dict_sql \t label_en \t col_group \t id
 * id 取**当前正式库**的 yj_field.id(只用于同 seq 并列时的名次,migration 现场实测值)。
 */
const NEW = [
  ['QC_INSP',
    "FIELD\tdetail\t105\t不合格率\t不合格率\t文本\t90\t---V\t\t\t\t\t\t\tDefect Rate\t\t16112"],
  ['QC_INSP',
    "FIELD\tdetail\t106\t是否全部入库\t是否全部入库\t下拉框\t110\tE--V\t\t\t\t\t\tSELECT v FROM (VALUES (N'是'),(N'否')) AS t(v)\tReceive All\t\t16113"],
  ['PURCHASE_IN',
    "FIELD\tdetail\t155\t不合格率\t不合格率\t文本\t90\t---V\t\t\t\t\t\t\tDefect Rate\t\t16114"],
]

let s = fs.readFileSync(P, 'utf8')
if (s.includes('\r\n')) throw new Error('基线 dump 出现 CRLF —— 请保持 LF(见 31028db1c 的教训)')
let changed = 0
for (const [panel, line] of NEW) {
  if (s.includes(line)) { console.log(`[skip] ${panel} ${line.split('\t')[3]} 已在基线里`); continue }
  // 历次做法:新行插在 `===== 面板 =====` 之后、`-- yj_field (place, seq)` 之前
  // (生成器按 (seq,id) 重排,文件内位置不影响 ord;这样 diff 最直观)。
  const anchor = `===== ${panel} =====\n`
  const i = s.indexOf(anchor)
  if (i < 0) throw new Error(`基线 dump 找不到 ${panel} 的 yj_field 锚点`)
  s = s.slice(0, i + anchor.length) + line + '\n' + s.slice(i + anchor.length)
  changed++
  console.log(`[insert] ${panel} ${line.split('\t')[3]}`)
}
fs.writeFileSync(P, s, 'utf8')
console.log(`[done] 新增 ${changed} 行 → ${path.relative(ROOT, P)}`)
