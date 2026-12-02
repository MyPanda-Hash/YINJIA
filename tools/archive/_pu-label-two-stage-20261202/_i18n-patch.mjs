/**
 * _i18n-patch.mjs — 给「打印材料码·两段式打码」补 10 语言词条(2026-12-02)
 *
 * 用户口径:
 *   图一「生产日期自动当天填充,打印材料码不提供填写批次号」
 *   图二「上下调换,打印批次号现在是手动填」
 *   + 追问答复「二维码不带批次号,批次号由生单来决定就行……就是供应商打印一次,采购订单生单后再打印一次。
 *     我希望在打印上可以看到这个流程」
 *
 * 新增词条插在「每箱数量」那一行后面(同一族词条,便于以后整族查找);
 * ② 顺带改写 en / zh-TW 里「带入后锁定提示」那条(批次号输入框已撤,提示里不能再提"改上面的批次号")。
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const LOCALES = join(here, '..', '..', '..', 'frontend', 'src', 'i18n', 'locales')

/** 每条词条的 10 语译名(key 顺序即插入顺序) */
const KEYS = [
  {
    key: '① 本次打印（供应商）：卡面「批次」留空手写，二维码不带批次号',
    v: {
      en: '① This print (supplier): the "Batch" field is left blank for handwriting and the QR code carries no batch no.',
      'zh-TW': '① 本次列印（供應商）：卡面「批次」留空手寫，二維碼不帶批次號',
      ja: '① 今回の印刷（サプライヤー）：カードの「批次」欄は手書き用に空欄、QRコードにバッチ番号は含めません',
      de: '① Dieser Druck (Lieferant): Das Feld „Charge“ bleibt zum Handschreiben leer, der QR-Code enthält keine Chargennummer',
      es: '① Esta impresión (proveedor): el campo «Lote» queda en blanco para escribirlo a mano y el código QR no incluye lote',
      fr: '① Cette impression (fournisseur) : le champ « Lot » reste vide pour être écrit à la main et le QR code ne contient pas de lot',
      ko: '① 이번 인쇄(공급업체): 「배치」란은 직접 기입하도록 비워 두고, QR 코드에는 배치 번호를 넣지 않습니다',
      ru: '① Эта печать (поставщик): поле «Партия» остаётся пустым для заполнения от руки, QR-код без номера партии',
      th: '① การพิมพ์ครั้งนี้ (ผู้จัดหา): ช่อง 「批次」 เว้นว่างไว้เขียนด้วยมือ และคิวอาร์โค้ดไม่มีเลขล็อต',
      vi: '① Lần in này (nhà cung cấp): ô «Lô» để trống để viết tay, mã QR không kèm số lô',
    },
  },
  {
    key: '② 生单后回到这里，在「已生单可补打」里按生单定的批次号再打一次（卡面与二维码就带批次号）',
    v: {
      en: '② After the receipt is created, come back and print again from "Supplement for received qty" using that batch no. — that label and its QR code carry it',
      'zh-TW': '② 生單後回到這裡，在「已生單可補打」裡按生單定的批次號再打一次（卡面與二維碼就帶批次號）',
      ja: '② 伝票生成後にここへ戻り、「已生単可補打（生成済みの補印）」でそのバッチ番号により再印刷します（そのカードとQRコードにはバッチ番号が入ります）',
      de: '② Nach der Belegerstellung hierher zurückkehren und unter „Nachdruck für bereits erzeugte Menge“ mit dieser Chargennummer erneut drucken (dann tragen Karte und QR-Code die Charge)',
      es: '② Tras crear el documento, vuelva aquí y reimprima desde «Suplemento de cantidad recibida» con ese lote (esa etiqueta y su QR lo llevan)',
      fr: '② Après création du document, revenez ici et réimprimez depuis « Réimpression pour quantité réceptionnée » avec ce lot (l\'étiquette et son QR le portent)',
      ko: '② 전표 생성 후 여기로 돌아와 「기생성분 보충 인쇄」에서 그 배치 번호로 다시 인쇄하세요(그 카드와 QR 코드에 배치 번호가 들어갑니다)',
      ru: '② После создания документа вернитесь сюда и напечатайте повторно в «Допечать для уже принятого количества» с этим номером партии (тогда он будет на карте и в QR-коде)',
      th: '② หลังออกเอกสารแล้ว ให้กลับมาที่นี่และพิมพ์ซ้ำใน 「พิมพ์ซ่อมสำหรับของที่รับแล้ว」 ด้วยเลขล็อตนั้น (ป้ายและคิวอาร์โค้ดจะแสดงเลขล็อต)',
      vi: '② Sau khi tạo chứng từ, quay lại đây và in lại trong «In bổ sung cho lượng đã nhận» với số lô đó (nhãn và mã QR sẽ có số lô)',
    },
  },
  {
    key: '未定（生单后确定）',
    v: {
      en: 'TBD (set when the receipt is created)',
      'zh-TW': '未定（生單後確定）',
      ja: '未定（伝票生成時に確定）',
      de: 'Offen (wird bei der Belegerstellung festgelegt)',
      es: 'Pendiente (se define al crear el documento)',
      fr: 'À définir (fixé à la création du document)',
      ko: '미정(전표 생성 시 확정)',
      ru: 'Не определён (задаётся при создании документа)',
      th: 'ยังไม่กำหนด (กำหนดเมื่อออกเอกสาร)',
      vi: 'Chưa xác định (xác định khi tạo chứng từ)',
    },
  },
  {
    key: '生单时定号',
    v: {
      en: 'Batch set at receipt',
      'zh-TW': '生單時定號',
      ja: '伝票生成時に採番',
      de: 'Charge bei Belegerstellung',
      es: 'Lote al crear el documento',
      fr: 'Lot défini à la création',
      ko: '전표 생성 시 번호 확정',
      ru: 'Номер при создании документа',
      th: 'กำหนดเลขตอนออกเอกสาร',
      vi: 'Định số khi tạo chứng từ',
    },
  },
  {
    key: '批次号待生单确定',
    v: {
      en: 'batch no. pending receipt creation',
      'zh-TW': '批次號待生單確定',
      ja: 'バッチ番号は伝票生成時に確定',
      de: 'Charge wird bei der Belegerstellung festgelegt',
      es: 'el lote se define al crear el documento',
      fr: 'lot défini à la création du document',
      ko: '배치 번호는 전표 생성 시 확정',
      ru: 'номер партии будет задан при создании документа',
      th: 'เลขล็อตจะกำหนดเมื่อออกเอกสาร',
      vi: 'số lô sẽ được xác định khi tạo chứng từ',
    },
  },
  {
    key: '未填',
    v: {
      en: 'not filled',
      'zh-TW': '未填',
      ja: '未入力',
      de: 'nicht ausgefüllt',
      es: 'sin rellenar',
      fr: 'non renseigné',
      ko: '미입력',
      ru: 'не заполнено',
      th: 'ยังไม่กรอก',
      vi: 'chưa nhập',
    },
  },
]

/** ② 带入口径改写的旧键(en / zh-TW 里才有) */
const LOCK_OLD = '已按采购订单打印记录带入：本次打印数量和行已锁定；「每箱数量」仍可填，也能改上面的批次号与生产日期'
const LOCK_NEW = {
  key: '已按采购订单打印记录带入：本次打印数量和行已锁定；「每箱数量」仍可填，也能改上面的生产日期',
  v: {
    en: 'Loaded from the purchase-order print record: the print qty and lines are locked; the qty per box is still editable, as is the production date above',
    'zh-TW': '已按採購訂單列印記錄帶入：本次列印數量和行已鎖定；「每箱數量」仍可填，也能改上面的生產日期',
    ja: '購買発注の印刷記録から取り込み済み：今回の印刷数量と行はロックされています。「1箱あたり数量」は入力でき、上の生産日も変更できます',
    de: 'Aus dem Bestell-Druckdatensatz übernommen: Druckmenge und Zeilen sind gesperrt; die Menge pro Karton bleibt eingebbar, ebenso das Produktionsdatum oben',
    es: 'Cargado desde el registro de impresión del pedido: la cantidad y las líneas están bloqueadas; la cantidad por caja sigue editable, igual que la fecha de producción de arriba',
    fr: 'Chargé depuis l\'enregistrement d\'impression de la commande : la quantité et les lignes sont verrouillées ; la quantité par carton reste modifiable, comme la date de production ci-dessus',
    ko: '구매발주 인쇄 기록에서 불러왔습니다: 인쇄 수량과 행은 잠겨 있고, 「상자당 수량」과 위쪽 생산일은 수정할 수 있습니다',
    ru: 'Загружено из записи печати заказа: количество и строки заблокированы; количество в коробке и дата производства выше остаются доступными для изменения',
    th: 'นำเข้าจากบันทึกการพิมพ์ใบสั่งซื้อ: จำนวนที่พิมพ์และรายการถูกล็อก ส่วนจำนวนต่อกล่องและวันที่ผลิตด้านบนยังแก้ไขได้',
    vi: 'Đã nạp từ bản ghi in đơn mua: số lượng in và dòng đã bị khóa; số lượng mỗi thùng và ngày sản xuất ở trên vẫn sửa được',
  },
}

const FILES = ['en', 'zh-TW', 'ja', 'de', 'es', 'fr', 'ko', 'ru', 'th', 'vi']
const esc = (s) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")

let touched = 0
for (const loc of FILES) {
  const file = join(LOCALES, `${loc}.js`)
  let src = readFileSync(file, 'utf8')
  const before = src

  // ① 新词条:插在「每箱数量」那一行后面(同一个 biz 字典)
  const anchor = /^([ \t]*)'每箱数量':[^\n]*\n/m
  const m = src.match(anchor)
  if (!m) throw new Error(`${loc}.js 找不到 '每箱数量' 锚点`)
  const indent = m[1]
  const block = KEYS.map((k) => {
    const text = k.v[loc]
    if (!text) throw new Error(`${loc}.js 缺词条译名:${k.key}`)
    return `${indent}'${esc(k.key)}': '${esc(text)}',\n`
  }).join('')
  // 只插一次(幂等:先剔掉已存在的同名行)
  for (const k of KEYS) {
    src = src.split('\n').filter((line) => !line.startsWith(`${indent}'${esc(k.key)}':`)).join('\n')
  }
  const m2 = src.match(anchor)
  if (!m2) throw new Error(`${loc}.js 锚点在剔除后消失`)
  src = src.replace(anchor, (all) => all + block)

  // ② 锁定提示键改写
  //    · 老键在(en / zh-TW)→ 整行换成新文案;
  //    · 老键不在(ja/de/es/fr/ko/ru/th/vi)→ 这条文案变了,等于新文案 ⇒ 顺手补一条,
  //      否则切到这些语言时它会回退成中文(AGENTS §2.1)。
  const indent2 = indent
  const newLine = `${indent2}'${esc(LOCK_NEW.key)}': '${esc(LOCK_NEW.v[loc])}',\n`
  const rxOld = new RegExp(`^([ \\t]*)'${esc(LOCK_OLD)}':[^\\n]*\\n`, 'm')
  if (rxOld.test(src)) {
    src = src.replace(rxOld, newLine)
  } else if (LOCK_NEW.v[loc] && !src.includes(`'${esc(LOCK_NEW.key)}':`)) {
    const anchor2 = /^([ \t]*)'每箱数量':[^\n]*\n/m
    src = src.replace(anchor2, (all) => all + newLine)
  }

  if (src !== before) { writeFileSync(file, src, 'utf8'); touched++ }
  console.log(`✓ ${loc}.js`)
}
console.log(`\n完成:${touched}/${FILES.length} 个语言包写盘`)
