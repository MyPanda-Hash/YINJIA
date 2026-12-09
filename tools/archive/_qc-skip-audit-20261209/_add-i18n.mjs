/**
 * _add-i18n.mjs —— 一次性把「来料检验单·跳检审核」的新文案插进 10 个语言包(2026-12-09)。
 *
 * 为什么用脚本而不是手改 10 个 200~540KB 的文件:
 *   · 手工编辑极易漏行/串位,且 PowerShell 控制台编码会把中文写坏(实测);
 *   · 本脚本按**锚点行**('生成采购入库单')之后插入,幂等(已有同名键就跳过),写完统一 UTF-8 无 BOM。
 *
 * 用法(仓库根):node tools/archive/_qc-skip-audit-20261209/_add-i18n.mjs [--check]
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '../../..')
const DIR = path.join(ROOT, 'frontend/src/i18n/locales')
const ANCHOR = "'生成采购入库单':"

/** 源文案(中文,= tt() 的 key)→ 各语言译文 */
const T = {
  '跳检审核': {
    en: 'Skip Inspection & Approve', ja: '検査スキップ承認', ko: '검사 생략 승인', de: 'Prüfung überspringen & freigeben',
    fr: 'Ignorer le contrôle et valider', es: 'Omitir inspección y aprobar', ru: 'Пропустить контроль и утвердить',
    th: 'ข้ามการตรวจสอบและอนุมัติ', vi: 'Bỏ qua kiểm tra và duyệt', 'zh-TW': '跳檢審核',
  },
  '跳检审核确认': {
    en: 'Confirm skip inspection', ja: '検査スキップの確認', ko: '검사 생략 확인', de: 'Prüfung überspringen bestätigen',
    fr: 'Confirmer l\'ignorance du contrôle', es: 'Confirmar omitir inspección', ru: 'Подтвердить пропуск контроля',
    th: 'ยืนยันข้ามการตรวจสอบ', vi: 'Xác nhận bỏ qua kiểm tra', 'zh-TW': '跳檢審核確認',
  },
  '跳检审核：不校验「合格数量」，整单所有明细按「送检数量」全部生成采购入库单，不生成暂收退回单。': {
    en: 'Skip inspection: no qualified quantity is required. Every line is fully received into the purchase receipt at the inspected quantity; no temporary return note is created.',
    ja: '検査スキップ:合格数量は不要です。全明細を受入数量でそのまま購買入庫し、一時返品伝票は作成しません。',
    ko: '검사 생략: 합격 수량은 필요하지 않습니다. 모든 행을 검사 수량대로 전량 구매 입고하며 임시 반품 전표를 만들지 않습니다.',
    de: 'Prüfung überspringen: Die Gutmenge ist nicht erforderlich. Jede Zeile wird in der geprüften Menge vollständig in den Wareneingang übernommen; es wird kein temporärer Rücklieferbeleg erzeugt.',
    fr: 'Ignorer le contrôle : la quantité conforme n\'est pas requise. Chaque ligne est réceptionnée en totalité dans l\'entrée d\'achat ; aucun bon de retour temporaire n\'est créé.',
    es: 'Omitir inspección: no se requiere la cantidad conforme. Cada línea se recibe completa en la entrada de compra según la cantidad inspeccionada; no se crea un albarán de devolución temporal.',
    ru: 'Пропуск контроля: годное количество не требуется. Каждая строка принимается полностью в приходную накладную по проверенному количеству; временный документ возврата не создаётся.',
    th: 'ข้ามการตรวจสอบ: ไม่ต้องกรอกจำนวนที่ผ่าน แต่ละบรรทัดจะรับเข้าคลังตามจำนวนที่ตรวจทั้งหมด และไม่สร้างใบส่งคืนชั่วคราว',
    vi: 'Bỏ qua kiểm tra: không cần số lượng đạt. Mỗi dòng được nhập toàn bộ vào phiếu nhập mua theo số lượng kiểm tra; không tạo phiếu trả hàng tạm.',
    'zh-TW': '跳檢審核：不校驗「合格數量」，整單所有明細按「送檢數量」全部產生採購入庫單，不產生暫收退回單。',
  },
  '之后的检验数据记录仍可照常补填、审批，补填不会再影响已生成的入库单。': {
    en: 'The inspection data record can still be filled in and approved later; doing so will not change the generated receipt.',
    ja: '検査データ記録は後から入力・承認できます。入力しても作成済みの入庫伝票は変わりません。',
    ko: '검사 데이터 기록은 나중에 작성·승인할 수 있으며, 작성해도 이미 생성된 입고 전표는 변경되지 않습니다.',
    de: 'Der Prüfdatensatz kann später ausgefüllt und freigegeben werden; dies ändert den erzeugten Wareneingang nicht.',
    fr: 'L\'enregistrement de contrôle peut être complété et validé plus tard ; cela ne modifiera pas l\'entrée déjà générée.',
    es: 'El registro de datos de inspección aún puede completarse y aprobarse después; hacerlo no cambiará la entrada generada.',
    ru: 'Запись данных контроля можно заполнить и утвердить позже; это не изменит созданную приходную накладную.',
    th: 'ยังสามารถกรอกและอนุมัติบันทึกข้อมูลการตรวจภายหลังได้ โดยจะไม่กระทบใบรับเข้าที่สร้างแล้ว',
    vi: 'Bản ghi dữ liệu kiểm tra vẫn có thể điền và duyệt sau; việc này không làm thay đổi phiếu nhập đã tạo.',
    'zh-TW': '之後的檢驗資料記錄仍可照常補填、審批，補填不會再影響已產生的入庫單。',
  },
  '确认按跳检审核把这批料全部入库吗？': {
    en: 'Receive this whole batch via skip inspection?', ja: 'このロットを検査スキップで全数入庫しますか？',
    ko: '이 배치를 검사 생략으로 전량 입고하시겠습니까?', de: 'Diese Charge per Prüfung-überspringen vollständig einlagern?',
    fr: 'Réceptionner tout ce lot en ignorant le contrôle ?', es: '¿Recibir todo el lote omitiendo la inspección?',
    ru: 'Принять всю партию с пропуском контроля?', th: 'รับเข้าล็อตนี้ทั้งหมดโดยข้ามการตรวจสอบหรือไม่?',
    vi: 'Nhập toàn bộ lô này bằng cách bỏ qua kiểm tra?', 'zh-TW': '確認按跳檢審核把這批料全部入庫嗎？',
  },
  '确认跳检审核': {
    en: 'Skip inspection & approve', ja: '検査スキップを実行', ko: '검사 생략 승인', de: 'Prüfung überspringen',
    fr: 'Ignorer le contrôle et valider', es: 'Omitir inspección y aprobar', ru: 'Пропустить контроль и утвердить',
    th: 'ยืนยันข้ามการตรวจสอบ', vi: 'Bỏ qua kiểm tra và duyệt', 'zh-TW': '確認跳檢審核',
  },
  '已跳检审核，全部按送检数量生成采购入库单': {
    en: 'Skipped inspection: the whole batch was received into the purchase receipt',
    ja: '検査スキップしました。全数を購買入庫しました',
    ko: '검사 생략 완료: 전량 구매 입고되었습니다',
    de: 'Prüfung übersprungen: Charge vollständig in den Wareneingang übernommen',
    fr: 'Contrôle ignoré : lot réceptionné en totalité dans l\'entrée d\'achat',
    es: 'Inspección omitida: lote recibido completo en la entrada de compra',
    ru: 'Контроль пропущен: партия полностью принята в приходную накладную',
    th: 'ข้ามการตรวจสอบแล้ว รับเข้าคลังตามจำนวนที่ตรวจทั้งหมด',
    vi: 'Đã bỏ qua kiểm tra: nhập toàn bộ vào phiếu nhập mua',
    'zh-TW': '已跳檢審核，全部按送檢數量產生採購入庫單',
  },
  '跳检审核失败': {
    en: 'Skip inspection failed', ja: '検査スキップに失敗しました', ko: '검사 생략 실패', de: 'Prüfung überspringen fehlgeschlagen',
    fr: 'Échec de l\'ignorance du contrôle', es: 'Error al omitir la inspección', ru: 'Не удалось пропустить контроль',
    th: 'ข้ามการตรวจสอบไม่สำเร็จ', vi: 'Bỏ qua kiểm tra thất bại', 'zh-TW': '跳檢審核失敗',
  },
  '仅草稿可跳检审核': {
    en: 'Only draft documents can skip inspection', ja: '下書きの伝票のみ検査スキップできます',
    ko: '초안 전표만 검사 생략할 수 있습니다', de: 'Nur Entwürfe können die Prüfung überspringen',
    fr: 'Seuls les brouillons peuvent ignorer le contrôle', es: 'Solo los borradores pueden omitir la inspección',
    ru: 'Пропуск контроля доступен только для черновиков', th: 'ข้ามการตรวจสอบได้เฉพาะใบร่าง',
    vi: 'Chỉ phiếu nháp mới có thể bỏ qua kiểm tra', 'zh-TW': '僅草稿可跳檢審核',
  },
  '该单走两级审批：请用「提交审批」→「审批通过」逐级签核，不能跳检审核': {
    en: 'This document uses two-level approval: submit, then approve step by step; skip inspection is not available',
    ja: 'この伝票は二段階承認です:提出後、順に承認してください。検査スキップはできません',
    ko: '이 전표는 2단계 승인입니다: 제출 후 단계별로 승인하세요. 검사 생략은 불가합니다',
    de: 'Dieser Beleg nutzt eine zweistufige Freigabe: einreichen und dann schrittweise freigeben; Prüfung überspringen ist nicht möglich',
    fr: 'Ce document suit une validation à deux niveaux : soumettre puis valider étape par étape ; l\'ignorance du contrôle n\'est pas possible',
    es: 'Este documento usa aprobación en dos niveles: envíe y luego apruebe paso a paso; no se puede omitir la inspección',
    ru: 'Документ проходит двухуровневое утверждение: отправьте и утверждайте по шагам; пропуск контроля недоступен',
    th: 'เอกสารนี้ใช้การอนุมัติสองระดับ: ส่งขออนุมัติแล้วอนุมัติทีละขั้น ไม่สามารถข้ามการตรวจสอบได้',
    vi: 'Phiếu này dùng duyệt hai cấp: gửi duyệt rồi duyệt từng bước; không thể bỏ qua kiểm tra',
    'zh-TW': '該單走兩級審批：請用「提交審批」→「審批通過」逐級簽核，不能跳檢審核',
  },
  '该单已提交审批：请用「审批通过」完成审批，不能再跳检审核': {
    en: 'This document is already submitted for approval: use "Approve" to finish it; skip inspection is not available',
    ja: 'この伝票は承認申請済みです:「承認」で完了してください。検査スキップはできません',
    ko: '이 전표는 승인 요청되었습니다: "승인"으로 완료하세요. 검사 생략은 불가합니다',
    de: 'Dieser Beleg ist bereits zur Freigabe eingereicht: mit „Freigeben" abschließen; Prüfung überspringen ist nicht möglich',
    fr: 'Ce document est déjà soumis pour validation : utilisez « Valider » ; l\'ignorance du contrôle n\'est pas possible',
    es: 'Este documento ya está enviado para aprobación: use «Aprobar»; no se puede omitir la inspección',
    ru: 'Документ уже отправлен на утверждение: используйте «Утвердить»; пропуск контроля недоступен',
    th: 'เอกสารนี้ส่งขออนุมัติแล้ว: ใช้ "อนุมัติ" เพื่อเสร็จสิ้น ไม่สามารถข้ามการตรวจสอบได้',
    vi: 'Phiếu này đã gửi duyệt: dùng "Duyệt" để hoàn tất; không thể bỏ qua kiểm tra',
    'zh-TW': '該單已提交審批：請用「審批通過」完成審批，不能再跳檢審核',
  },
}

const LOCALES = ['en', 'ja', 'ko', 'de', 'fr', 'es', 'ru', 'th', 'vi', 'zh-TW']
const checkOnly = process.argv.includes('--check')
let changed = 0

for (const loc of LOCALES) {
  const file = path.join(DIR, `${loc}.js`)
  const src = fs.readFileSync(file, 'utf8')
  const missingKeys = Object.keys(T).filter((k) => !src.includes(`'${k.replace(/'/g, "\\'")}':`))
  if (!missingKeys.length) { console.log(`[skip] ${loc}: 全部 ${Object.keys(T).length} 条已存在`); continue }
  if (checkOnly) { console.log(`[缺] ${loc}: ${missingKeys.length} 条`); continue }

  const lines = src.split('\n')
  const anchorIdx = lines.findIndex((l) => l.includes(ANCHOR))
  if (anchorIdx < 0) throw new Error(`${loc}.js 找不到锚点行 ${ANCHOR}`)
  const indent = (lines[anchorIdx].match(/^\s*/) || [''])[0]
  const add = missingKeys.map((k) => {
    const val = T[k][loc]
    if (val === undefined) throw new Error(`${loc} 缺译文:${k}`)
    return `${indent}'${k.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}': '${val.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}',`
  })
  lines.splice(anchorIdx + 1, 0, ...add)
  fs.writeFileSync(file, lines.join('\n'), 'utf8')
  changed++
  console.log(`[写] ${loc}: +${add.length} 条`)
}
console.log(checkOnly ? '[check] 只检查,未改文件' : `[done] 改动 ${changed} 个语言包`)
