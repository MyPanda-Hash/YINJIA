/**
 * _i18n-patch-free-batch.mjs — 「生单不再被打印记录占位批次号」的提示词条(2026-12-02 第二轮)
 *
 * 用户原话:「这样，生单里面就不要打印的占位了批次号了。可以自由生单」
 * 分批送料弹窗「已打印待生单」区的提示从"勾选即按该批次号生单；勾到多个批次号会按号分成多张单据"
 * 改成"勾选即按上面填的批次号生单（打印记录不再决定批次号）" ⇒ 新词条要 10 语言齐(AGENTS §2.1)。
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const LOCALES = join(here, '..', '..', '..', 'frontend', 'src', 'i18n', 'locales')

const KEY = '勾选即按上面填的批次号生单（打印记录不再决定批次号）'
const V = {
  en: 'Checked lines are generated under the batch no. entered above (print records no longer decide it)',
  'zh-TW': '勾選即按上面填的批次號生單（列印記錄不再決定批次號）',
  ja: 'チェックした行は上に入力したバッチ番号で伝票生成します（印刷記録はバッチ番号を決めません）',
  de: 'Angehakte Zeilen werden mit der oben eingegebenen Chargennummer erzeugt (Druckdatensätze entscheiden sie nicht mehr)',
  es: 'Las líneas marcadas se generan con el lote escrito arriba (los registros de impresión ya no lo deciden)',
  fr: 'Les lignes cochées sont générées avec le lot saisi ci-dessus (les enregistrements d\'impression ne le déterminent plus)',
  ko: '체크한 행은 위에 입력한 배치 번호로 전표를 생성합니다(인쇄 기록이 배치 번호를 정하지 않습니다)',
  ru: 'Отмеченные строки создаются с номером партии, указанным выше (записи печати его больше не определяют)',
  th: 'รายการที่เลือกจะออกเอกสารด้วยเลขล็อตที่กรอกด้านบน (บันทึกการพิมพ์ไม่ได้กำหนดเลขล็อตแล้ว)',
  vi: 'Các dòng đã chọn được tạo chứng từ với số lô nhập ở trên (bản ghi in không còn quyết định số lô)',
}
const esc = (s) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")

for (const [loc, text] of Object.entries(V)) {
  const file = join(LOCALES, `${loc}.js`)
  const src = readFileSync(file, 'utf8')
  if (src.includes(`'${esc(KEY)}':`)) { console.log(`= ${loc}.js 已有该词条`); continue }
  const m = src.match(/^([ \t]*)'每箱数量':[^\n]*\n/m)
  if (!m) throw new Error(`${loc}.js 找不到 '每箱数量' 锚点`)
  const line = `${m[1]}'${esc(KEY)}': '${esc(text)}',\n`
  writeFileSync(file, src.replace(/^([ \t]*)'每箱数量':[^\n]*\n/m, (all) => all + line), 'utf8')
  console.log(`✓ ${loc}.js`)
}
