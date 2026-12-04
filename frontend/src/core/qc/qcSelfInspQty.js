/**
 * qcSelfInspQty.js — 「检验数据记录（自制）」QC_SELF_INSP_REC 的三个数量口径校验
 * (纯函数,无 Vue 依赖,可单测)。
 *
 * 【用户口径 / 契约】2026-12-04 SPEC §1.9 + §4.2:
 *   表头三格 `送检数量 / 合格数量 / 不合格数量`(小数),规则:
 *     · 空值跳过(格子没填就不判 —— 必填由元数据 required + 服务端 ensureRequiredFilled 管);
 *     · `合格数量 < 0` 或 `不合格数量 < 0` ⇒ 报错;
 *     · `送检数量` 有值时 `合格数量 > 送检数量` ⇒ 报错;
 *     · `送检数量` 有值时 `合格+不合格 > 送检数量` ⇒ 报错。
 *
 * 【只管提示,不改值】纸面(QcInspRecSheet,self 变体)watch 这三格,失败只弹
 * `ElMessage.warning(message)` —— **不静默把用户填的数改掉**(AGENTS §5⑥「读数读值」同款:
 * 悄悄改值会让用户以为"我填的就是存下去的")。真正拦人的闸门在服务端
 * `ButtonService.save()`(同一套规则),前端只是"少跑一趟、早点说清"。
 *
 * ⚠ 这里是**唯一真源**:后端同一口径另有一份(Java,跨语言不共用),改规则要两边同改。
 */

/** 报错文案(= 显示层中文;模板/服务端同一句话,en 译名见 i18n/locales/en.js) */
export const SELF_INSP_QTY_MSG = Object.freeze({
  NEGATIVE: '数量不能为负数',
  PASS_GT_SEND: '合格数量不能大于送检数量',
  SUM_GT_SEND: '合格+不合格不能大于送检数量',
})

/**
 * 取值 → 数字。空值(undefined / null / 空串 / 纯空白)返回 `null`(表示"没填");
 * 非数字(脏数据)也当没填 —— 不因为一格脏文本就把整张单判成不合格,
 * 保存时的类型校验交给元数据/服务端。
 * @returns {number|null}
 */
export function qtyNum(v) {
  if (v === undefined || v === null) return null
  const s = String(v).trim()
  if (!s) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

/**
 * 校验三个数量。
 * @param {{send?: any, pass?: any, fail?: any}} qty 送检 / 合格 / 不合格(字符串或数字)
 * @returns {{ok: boolean, message: string}} ok=false 时 message 为可直接显示的中文原因
 */
export function validateSelfInspQty({ send, pass, fail } = {}) {
  const s = qtyNum(send)
  const p = qtyNum(pass)
  const f = qtyNum(fail)

  // 负数:只看**填了值**的格子(空格子跳过)
  if ((p !== null && p < 0) || (f !== null && f < 0)) {
    return { ok: false, message: SELF_INSP_QTY_MSG.NEGATIVE }
  }
  // 没填送检数量 ⇒ 上界无从判断,下面两条一律跳过
  if (s === null) return { ok: true, message: '' }

  // 空格子按 0 参与合计(只判"合计超送检",不判"空格子算错")
  const pv = p ?? 0
  const fv = f ?? 0
  if (pv > s) return { ok: false, message: SELF_INSP_QTY_MSG.PASS_GT_SEND }
  if (pv + fv > s) return { ok: false, message: SELF_INSP_QTY_MSG.SUM_GT_SEND }
  return { ok: true, message: '' }
}
