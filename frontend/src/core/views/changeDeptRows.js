/**
 * changeDeptRows.js —— 产品变更申请单（RD_CHANGE）「会签人 → 部门评审行」的**纯计算**
 *
 * 用户口径（2026-12-02 第 5 条）：
 *   「根据会签人带入各个部门行」—— 纸面「三、部门评审意见」不该固定铺 7 个部门，
 *   而是按**选中的会签人各自所属部门**带行。
 *
 * 三件事，全部是纯函数（组件只负责把 head/detail 与接口数据喂进来）：
 *   ① {@link deptRowsBySigners}  账号集合 → 应铺的纸面部门行（按 yj_change_dept.sort 的纸面顺序）；
 *   ② {@link rebuildDeptRows}    按目标部门清单重建行：保留已填内容、补缺、移除不再属于所选会签人的行；
 *   ③ {@link rowHasContent}      被移除的行里是否已有内容（有内容才值得"寄存"回内存，见下）。
 *
 * 数据来源：`GET /px/rdChange/userDepts` → `{ depts:[纸面部门全量,按 sort], users:[{username,realName,depts}] }`，
 * 映射口径与服务端保存门禁同源（`yj_user.dept_id → yj_change_dept`，见 ButtonService.changeDeptsOf）。
 *
 * ⚠ 移除语义的边界（重要，别改成"顺手清库"）：
 *   · 本模块只改**前端 items**（纸面显示哪些行），不写库；
 *   · 服务端保存侧同口径（ButtonService.ensureChangeDeptRows，2026-12-02）：
 *     按本单「会签人」重算期望部门行 → 存活行复用、软删行复活、缺的插空行；
 *     **不再属于所选会签人的空行才软删**，已经填过内容（变更后内容/备注/签字/日期）的行一律保留并留日志；
 *   · `gateChangeDetail` 的「缺席行 = 原值补回」仍在（它只补**存活**行，不会把软删行拉回来），
 *     所以库里已经写过的意见不会因为前端移走一行而消失；
 *   · 为防"取消勾选又勾回来"时内容凭空消失，组件把**被移除且已有内容**的行寄存进
 *     `parked`（一个 Map<部门, row>），下一次重建遇到同一部门时优先取回它（内容原样回来）。
 */

/** 「三、部门评审意见」在明细里的表区值（与 recordSheetConfigs.dataTables.filterVal、后端 CHANGE_DEPT_SECTION 同名） */
export const CHANGE_DEPT_SECTION = '部门评审意见'
/** 行上的表区分块键（物理列） */
export const CHANGE_ROW_SECTION_KEY = '表区'
/** 行上的部门列（纸面部门名，与 lockKey 一致） */
export const CHANGE_DEPT_KEY = '部门'
/** 部门行里"有人填过"的列（判断要不要寄存） */
export const CHANGE_DEPT_FILL_KEYS = ['变更后内容', '备注', '签字', '日期']

/** 账号串/数组 → 去重后的账号数组（**不**重新实现切分口径：沿用 changeCosign.splitChangeSigners） */
function normSigners(signers) {
  const raw = Array.isArray(signers) ? signers : String(signers == null ? '' : signers).split(/[,，、;；\s]+/)
  const out = []
  const seen = new Set()
  for (const s of raw) {
    const v = String(s == null ? '' : s).trim()
    if (!v || seen.has(v)) continue
    seen.add(v)
    out.push(v)
  }
  return out
}

/**
 * 所选会签人 → 应铺的纸面部门行（顺序 = 纸面顺序，不是勾选顺序）。
 *
 * @param {{depts?: string[], users?: {username: string, depts?: string[]}[]}} payload
 *        `GET /px/rdChange/userDepts` 的 data；缺数据时返回空数组（调用方据此"什么都不做"，
 *        绝不能在接口没回来时把行清空 —— 那等于抹掉用户刚填的意见）。
 * @param {string[]|string} signers 会签人账号（数组或顿号串均可）
 * @returns {string[]} 纸面部门行名，按 `payload.depts` 的顺序
 */
export function deptRowsBySigners(payload, signers) {
  const wanted = new Set(normSigners(signers))
  const picked = new Set()
  if (wanted.size) {
    for (const u of Array.isArray(payload?.users) ? payload.users : []) {
      const name = String(u?.username == null ? '' : u.username).trim()
      if (!name || !wanted.has(name)) continue
      for (const d of Array.isArray(u?.depts) ? u.depts : []) {
        const dept = String(d == null ? '' : d).trim()
        if (dept) picked.add(dept)
      }
    }
  }
  const order = (Array.isArray(payload?.depts) ? payload.depts : []).map((d) => String(d == null ? '' : d).trim())
  if (order.length) return order.filter((d) => picked.has(d))
  // 兜底：映射表还没配（depts 空）但账号有 dept → 至少把人所属的部门铺出来
  return Array.from(picked)
}

/** 这一行在它自己的可填列上有没有内容（被移除前判断要不要寄存） */
export function rowHasContent(row, keys = CHANGE_DEPT_FILL_KEYS) {
  if (!row) return false
  return keys.some((k) => String(row[k] == null ? '' : row[k]).trim() !== '')
}

/**
 * 按目标部门清单重建「三、部门评审意见」的行。
 *
 * 规则（每条都对着一个真实翻车面）：
 *   · 已在目标清单里的部门 → **沿用原行对象**（id / 已填内容 / 签字 / 日期全部保留）；
 *   · 目标清单里缺的部门 → 补一条**空行**（只带 表区 + 部门，等价后端 ensureChangeDeptRows 新插那行）；
 *   · 不在目标清单里的部门 → 从 items 里移除（只改视图；库里已填内容由服务端"缺席行补回"兜住），
 *     移除的行连同内容一起交回调用方（`removedRows`），供下次重建时取回；
 *   · 同一部门出现多行（历史脏数据）→ 只留**第一行**，其余丢弃（纸上不允许两条同部门）；
 *   · 没有部门名的脏行 / 别的表区的行 → **原样留在原位**，不吞数据；
 *   · 其它表区的行保持相对次序，重建后的部门行插在原来的位置（首次则追加在末尾）。
 *
 * @param {object[]} items `head.detail.items`
 * @param {string[]} depts 目标部门清单（{@link deptRowsBySigners} 的输出）
 * @param {object} [opts]
 * @param {string} [opts.sectionKey='表区'] @param {string} [opts.sectionVal='部门评审意见']
 * @param {string} [opts.deptKey='部门']
 * @param {Map<string, object>|null} [opts.parked] 上次被移除行的寄存（命中则取回内容）
 * @returns {{items: object[], added: string[], removed: string[], kept: string[], removedRows: object[]}}
 */
export function rebuildDeptRows(items, depts, opts = {}) {
  const sectionKey = opts.sectionKey || CHANGE_ROW_SECTION_KEY
  const sectionVal = opts.sectionVal || CHANGE_DEPT_SECTION
  const deptKey = opts.deptKey || CHANGE_DEPT_KEY
  const parked = opts.parked instanceof Map ? opts.parked : null
  const source = Array.isArray(items) ? items : []
  const target = normSigners(depts)

  const isDeptRow = (r) => !!r && String(r[sectionKey] == null ? '' : r[sectionKey]) === sectionVal
  /** 部门名 → 该部门第一条存活行；重复行按"只留第一行"丢弃 */
  const existing = new Map()
  const before = []
  const after = []
  let seenDeptRow = false
  for (const r of source) {
    if (!isDeptRow(r)) {
      if (seenDeptRow) after.push(r)
      else before.push(r)
      continue
    }
    seenDeptRow = true
    const dept = String(r[deptKey] == null ? '' : r[deptKey]).trim()
    // 脏行（部门为空）：留在原位，别因为重建把它连同内容一起丢了
    if (!dept) { before.push(r); continue }
    if (!existing.has(dept)) existing.set(dept, r)
  }

  const rows = []
  const added = []
  const kept = []
  const removedRows = []
  for (const dept of target) {
    const live = existing.get(dept)
    if (live) {
      existing.delete(dept)
      rows.push(live)
      kept.push(dept)
      continue
    }
    const revived = parked ? parked.get(dept) : null
    if (revived) {
      rows.push(revived)
      kept.push(dept)
      continue
    }
    rows.push({ [sectionKey]: sectionVal, [deptKey]: dept })
    added.push(dept)
  }
  const removed = []
  for (const [dept, row] of existing) {
    removed.push(dept)
    removedRows.push(row)
  }
  return { items: [...before, ...rows, ...after], added, removed, kept, removedRows }
}

/**
 * 把「被移除且已有内容」的行登记进寄存 Map（原地修改，返回该 Map）。
 * 空行不寄存：下次补回来时本来就是空行，留着只是浪费内存。
 */
export function parkRemovedRows(parked, removedRows) {
  const box = parked instanceof Map ? parked : new Map()
  for (const row of Array.isArray(removedRows) ? removedRows : []) {
    const dept = String(row?.[CHANGE_DEPT_KEY] == null ? '' : row[CHANGE_DEPT_KEY]).trim()
    if (!dept || !rowHasContent(row)) continue
    box.set(dept, row)
  }
  return box
}
