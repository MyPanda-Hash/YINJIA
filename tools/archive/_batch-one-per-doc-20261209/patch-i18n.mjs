/**
 * patch-i18n.mjs — 「打印材料码·批次号整单一个(预填可改)」的两条新词条补 10 语言(2026-12-09)
 *
 * 新词条(锚点 = 每个语言包里唯一一处 `'批次号':`,插在它后面):
 *   ① '批次号按物料自动取号,整张单统一一个;改了所有行都按这个号打'  —— 弹窗里那行灰色说明
 *      (送货单「打印材料码」2026-12-15 就在用这条,但当时 10 语言都没补 ⇒ 本脚本一并补上)
 *   ② '请填写批次号(必填)'                                        —— 批次号必填校验的提示
 *
 * 幂等:已存在的键跳过,不重复插,也不改写已有译文。
 * 用法:node tools/archive/_batch-one-per-doc-20261209/patch-i18n.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const LOCALES = resolve(here, '../../../frontend/src/i18n/locales')

const K1 = '批次号按物料自动取号,整张单统一一个;改了所有行都按这个号打'
const K2 = '请填写批次号(必填)'

const TEXT = {
  en: ['Batch No. is auto-numbered per material, one per document; editing it applies to every line',
    'Please fill batch no (required)'],
  'zh-TW': ['批次號按物料自動取號,整張單統一一個;改了所有行都按這個號打', '請填寫批次號(必填)'],
  ja: ['ロット番号は品目ごとに自動採番され、伝票で1つに統一されます。変更すると全行がこの番号で印刷されます',
    'ロット番号を入力してください(必須)'],
  ko: ['배치 번호는 품목별로 자동 채번되며 전표당 하나로 통일됩니다. 수정하면 모든 행이 이 번호로 인쇄됩니다',
    '배치 번호를 입력하세요(필수)'],
  de: ['Chargennummer wird je Material automatisch vergeben, eine pro Beleg; Änderung gilt für alle Zeilen',
    'Bitte Chargennummer eingeben (Pflichtfeld)'],
  fr: ['Le numéro de lot est généré automatiquement par article, un seul par document ; la modification s\'applique à toutes les lignes',
    'Veuillez saisir le numéro de lot (obligatoire)'],
  es: ['El número de lote se genera automáticamente por artículo, uno por documento; el cambio se aplica a todas las líneas',
    'Introduzca el número de lote (obligatorio)'],
  ru: ['Номер партии присваивается автоматически по материалу, один на документ; изменение применяется ко всем строкам',
    'Укажите номер партии (обязательно)'],
  th: ['หมายเลขแบทช์จะออกอัตโนมัติตามวัสดุ หนึ่งหมายเลขต่อเอกสาร; แก้ไขแล้วทุกบรรทัดจะใช้หมายเลขนี้',
    'กรุณากรอกหมายเลขแบทช์ (จำเป็น)'],
  vi: ['Số lô được cấp tự động theo vật tư, một số cho mỗi chứng từ; sửa sẽ áp dụng cho tất cả dòng',
    'Vui lòng nhập số lô (bắt buộc)'],
}

const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'")

for (const [loc, [t1, t2]] of Object.entries(TEXT)) {
  const file = resolve(LOCALES, `${loc}.js`)
  let src = readFileSync(file, 'utf8')
  const lines = src.split('\n')
  const at = lines.findIndex((l) => /^\s*'批次号':/.test(l))
  if (at < 0) throw new Error(`${loc}.js 里找不到锚点 '批次号':`)
  const indent = lines[at].match(/^(\s*)/)[1]
  const add = []
  if (!src.includes(`'${esc(K1)}':`) && !src.includes(`'${K1}':`)) add.push(`${indent}'${K1}': '${t1}',`)
  if (!src.includes(`'${K2}':`)) add.push(`${indent}'${K2}': '${t2}',`)
  if (!add.length) { console.log(`${loc}: 已有全部词条,跳过`); continue }
  lines.splice(at + 1, 0, ...add)
  src = lines.join('\n')
  writeFileSync(file, src, 'utf8')
  console.log(`${loc}: 插入 ${add.length} 条`)
}
