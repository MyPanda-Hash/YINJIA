/**
 * scanCode.js — 现场标签码的解析与「批次勾选 + 先进先出」判定(2026-10-21)
 *
 * 为什么单独一个模块:解析和 FIFO 判定都是纯函数,能被 `node --test` 钉死边界;
 * 页面(MobilePick.vue)只负责交互。
 *
 * 现场实际码型(用户 2026-10-21 给的真实样例):
 *   工单码      `0@GD-2026-10-0221@1001`
 *                └ 首段 0 是占位、无业务含义;第 2 段 = 工单号;
 *                  第 3 段 = **1000 + 工单行号**(1000 是固定尾数前缀,只有后面的数字是行号)
 *                  ⇒ 1001 → 行号 1
 *   商品码      `0@YJ-ZZ-001`             → 物料编码,不带批次
 *   采购标识码  `0@YJ-ZZ-001@20261021`    → 物料编码 + 批次号
 *
 * ⚠ 解析**必须由调用方声明目标**(扫给工单 / 扫给物料),不能靠猜:
 *   第 3 段 `1001`(1000+行号)与 `20261021`(批次日期)都是纯数字,
 *   单看字符串无法区分。页面里哪个输入框触发的扫码,就是哪个目标。
 */

import { fifoSort, batchDate } from './scanPick.js'
import { selfmadeQrParts } from './selfmadeQty.js'
import { defaultLotFirst, isDefaultLot } from './batchAlloc.js'

/** 四位小数取整(与后端 decimal(18,4) 同口径) */
function round4(n) {
  const v = Number(n)
  if (!Number.isFinite(v)) return 0
  return Math.round(v * 10000) / 10000
}

/**
 * 把原始码切成「有效段」——丢掉首段占位。
 *
 * 分隔符按现场:`@` 为主;历史标签有 `|`(见 scanPick.parseBarcode),一并兼容。
 * 首段判定:纯数字且 ≤ 3 位(典型就是 `0`)视为占位丢弃;
 * 其它情况(如首段就是物料编码)原样保留,避免把 `062` 这类真编码吃掉。
 *
 * @param {string} raw 扫码/手输原串
 * @returns {string[]} 有效段
 */
export function splitScan(raw) {
  const text = String(raw == null ? '' : raw).trim()
  if (!text) return []
  const sep = text.includes('@') ? '@' : (text.includes('|') ? '|' : '')
  let segs = (sep ? text.split(sep) : [text]).map((s) => s.trim()).filter((s) => s !== '')
  if (segs.length > 1 && /^\d{1,3}$/.test(segs[0])) segs = segs.slice(1)
  return segs
}

/**
 * 解析工单码。
 *
 * <p>2026-11-18:**领料单纸面二维码多一段领料标记**(`A`=组装领料 / `M`=混料领料)——
 * 用户口径「混料和组装的二维码是一样的,需要在二维码上多一位作为标记」。
 * 例:`0@GD-2026-10-0221@1001@M` ⇒ { wo:'GD-2026-10-0221', line:1, kind:'混料' }。
 * 老的三段码(打印工单/任务单上的)没有这一段,{@code kind} 记空串,行为与以前完全一致。
 *
 * <p>2026-12-11:**混料每轮一张材料出库单,二维码再加第 5 段 = 本轮单号**
 * (`0@GD-2026-10-0221@1001@M@LL-2026-12-0007`,方案 §4.1 第 4 条 / §11.2「扫码解析」)。
 * 多一段不破坏老码:没有第 5 段时 {@code docNo} 记空串。
 *
 * @param {string} raw `0@GD-2026-10-0221@1001` / `…@1001@M` / `…@1001@M@LL-2026-12-0007`
 * @returns {{ ok: boolean, wo: string, line: number, kind?: '组装'|'混料'|'', docNo?: string,
 *            reason?: 'empty'|'no-wo' }}
 *          line=0 表示码里没带行号(只有两段);docNo='' 表示码里没带轮次单号
 */
export function parseWorkOrderCode(raw) {
  const segs = splitScan(raw)
  if (!segs.length) return { ok: false, wo: '', line: 0, reason: 'empty' }
  const wo = segs[0]
  if (!wo) return { ok: false, wo: '', line: 0, reason: 'no-wo' }
  let line = 0
  const tail = segs[1]
  if (tail && /^\d+$/.test(tail)) {
    const n = Number(tail)
    // 1000+行号:减去固定前缀;万一厂商换了前缀,退化为「原样当行号」也不会崩
    line = n >= 1000 ? n - 1000 : n
  }
  return { ok: true, wo, line, kind: kindOf(segs[2]), docNo: docNoOf(segs[3]) }
}

/**
 * 工单码第 5 段的「本轮单号」(`''` = 老码,没有这一位)。
 *
 * <p>只认**像单据号**的形态(字母-…),防止把「每箱数量」之类纯数字段误当单号 ——
 * 纯数字一律返回空串(那种码不该在这一层被当成轮次单号)。
 *
 * @param {any} seg 第 5 段原文
 * @returns {string}
 */
export function docNoOf(seg) {
  const s = String(seg == null ? '' : seg).trim()
  if (!s) return ''
  return /^[A-Za-z][A-Za-z0-9]*-\S+$/.test(s) ? s : ''
}

/**
 * 工单码第 4 段的「领料标记」→ 领料类型(`''` = 老码,没有这一位)。
 *
 * @param {any} seg 第 4 段原文
 * @returns {'组装'|'混料'|''}
 */
export function kindOf(seg) {
  const s = String(seg == null ? '' : seg).trim().toUpperCase()
  if (!s) return ''
  if (s === 'A' || s === '组装' || s === 'ASSEMBLY') return '组装'
  if (s === 'M' || s === '混料' || s === 'MIX') return '混料'
  return ''
}

/**
 * 解析物料码(商品码 / 采购标识码 / 材料仓码)。
 *
 * <p>码格式(标识卡,见 `core/panel/companyCode.js`):`公司代码@物料编码[@批号[@每箱数量]]`,
 * `splitScan` 已把首段公司代码丢掉 ⇒ 段顺序 = 物料编码 / 批号 / 每箱数量。
 *
 * <p>2026-12-02 用户口径:「手机扫码的物料码会带(现在二维码)批次号和数量,要显示他们的信息,
 * 最好可以连带出仓库信息。但是不影响实际逻辑。」⇒ 这里把第 4 段也拆出来,交给页面**只做展示**;
 * 批号仍只用于"扫到的那一批排序优先",批号/数量都不参与领料判定。
 *
 * @param {string} raw `0@YJ-ZZ-001` / `0@YJ-ZZ-001@20261021` / `0@YJ-ZZ-001@20261021@100`
 * @returns {{ ok: boolean, code: string, batch: string, boxQty: number, reason?: 'empty'|'no-code' }}
 *          boxQty = 码里的数量(每箱数量);没有或不是正数 ⇒ 0
 */
export function parseMaterialCode(raw) {
  const segs = selfmadeQrParts(String(raw ?? '').trim()) ?? splitScan(raw)
  if (!segs.length) return { ok: false, code: '', batch: '', boxQty: 0, reason: 'empty' }
  const code = segs[0]
  if (!code) return { ok: false, code: '', batch: '', boxQty: 0, reason: 'no-code' }
  const batch = segs.length > 1 ? segs[1] : ''
  const box = segs.length > 2 ? Number(String(segs[2]).replace(/[^\d.]/g, '')) : 0
  const boxQty = Number.isFinite(box) && box > 0 ? Math.round(box * 10000) / 10000 : 0
  return { ok: true, code, batch, boxQty }
}

/**
 * 把 v_stock_pick 的行整理成「可勾选的批次行」,按先进先出排好。
 *
 * 每行结构:`{ row, lot, warehouse, avail, qty, checked, scanned }`
 *   avail   该(物料,仓库,批号)的现存量
 *   qty     本次从这一批领多少(按勾选顺序自动填)
 *   checked 是否勾选(只有勾上的批次参与本次出库)
 *   scanned 是否就是扫到的那一批(页面标亮)
 *
 * <p>🔴 2026-11-28 用户口径:「并且把 PC0000 放在最上面」——
 * 金蝶对不分批商品统一填默认批号 `PC0000`,现场真正的货压在这一批上;
 * 按批号日期排(FIFO)它取不到日期会被排到最后,现场要翻到表格最下面才勾得到。
 * ⇒ 排序改成 **PC0000 最前 → 其余按批号日期先进先出**(见 batchAlloc.defaultLotFirst)。
 *
 * @param {any[]} rows v_stock_pick 行
 * @param {string} [scannedBatch] 码里带的批次号(没有则空)
 */
export function makeBatchRows(rows, scannedBatch = '') {
  const want = String(scannedBatch || '').trim()
  return defaultLotFirst(fifoSort(rows)).map((row) => {
    const lot = String(row['批号'] || '').trim()
    const avail = round4(Number(row['现存量']) || 0)
    return {
      row,
      lot,
      lotDate: batchDate(lot),
      warehouse: String(row['仓库'] || row['仓库编码'] || '').trim(),
      warehouseCode: String(row['仓库编码'] || '').trim(),
      avail,
      qty: 0,
      checked: false,
      scanned: !!want && lot === want,
    }
  })
}

/**
 * 按先进先出自动分配这次要领的数量(默认勾选)。
 *
 * 口径(用户 2026-10-20/10-21):日期在前的先扣,不够就扣下一批次,一次领用可拆成多条明细。
 * 纯函数:返回**新的数组**,不改入参,便于「用户手改后还能一键恢复先进先出」。
 *
 * @param {any[]} batchRows makeBatchRows 的结果
 * @param {number} need 本次领用总量
 * @returns {any[]} 新的 batchRows
 */
export function autoAllocateFifo(batchRows, need) {
  let left = round4(Number(need) || 0)
  return (Array.isArray(batchRows) ? batchRows : []).map((b) => {
    if (left <= 0 || b.avail <= 0) return { ...b, qty: 0, checked: false }
    const take = round4(Math.min(b.avail, left))
    left = round4(left - take)
    return { ...b, qty: take, checked: take > 0 }
  })
}

/**
 * 当前勾选是否**违反**先进先出。
 *
 * 判据:按 FIFO 顺序扫一遍,一旦某行「有货却没领完」(qty < avail)或「完全没领」(qty=0),
 * 后面还有行被领了 ⇒ 就是跳批,属于违反。
 * 全部只领最前面的一/几批、且最后一批是部分领取 ⇒ 合规。
 *
 * <p>2026-11-28:默认批号 `PC0000`(金蝶不分批商品的批号)**不算跳批** ——
 * 用户口径是它排最上面、先扣它;若不排除,几乎每张含 PC0000 的单都会被判成
 * 「不是先进先出」,那句提示就成了噪音。
 *
 * @param {any[]} batchRows 已按 FIFO 排序的行
 * @returns {boolean} true = 违反(需要在备注里写明)
 */
export function isNonFifo(batchRows) {
  let skipped = false
  for (const b of (Array.isArray(batchRows) ? batchRows : [])) {
    if (isDefaultLot(b?.lot)) continue
    const qty = round4(b.qty)
    if (qty > 0) {
      if (skipped) return true
      // 只领了一部分 ⇒ 后面的批次不许再动
      if (qty < b.avail) skipped = true
    } else if (b.avail > 0) {
      skipped = true
    }
  }
  return false
}

/**
 * 已勾选的行(按 FIFO 顺序),给页面拼明细用。
 * @param {any[]} batchRows
 */
export function selectedBatchRows(batchRows) {
  return (Array.isArray(batchRows) ? batchRows : []).filter((b) => round4(b.qty) > 0)
}

/** 已勾选数量合计 */
export function selectedTotal(batchRows) {
  return round4(selectedBatchRows(batchRows).reduce((s, b) => s + round4(b.qty), 0))
}

/**
 * 超领校验:勾选合计 vs 该物料可用量合计。
 * @returns {{ ok: boolean, over: number }}
 */
export function checkSelection(batchRows, need) {
  const total = selectedTotal(batchRows)
  const want = round4(Number(need) || 0)
  const avail = round4((Array.isArray(batchRows) ? batchRows : []).reduce((s, b) => s + b.avail, 0))
  if (total > avail) return { ok: false, over: round4(total - avail) }
  if (want > 0 && total > want) return { ok: false, over: round4(total - want) }
  return { ok: true, over: 0 }
}
