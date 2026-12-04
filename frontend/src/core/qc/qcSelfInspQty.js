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
 * 【2026-12-04 追加:从"提示"升级为"强制校验"】
 *   用户口径:「这个需要强制校验而不是作为单独一个提示」——
 *   · 纸面把违规的格子描红 + 抬头下常驻一行红字(`selfInspQtyIssueText`,带具体数字);
 *   · `PanelxList.saveInlineDraft()` 保存前**硬拦**("保存"与"保存为草稿"都拦,与 QC_BHC
 *     的不合格数量口径同款),提示同样带数字,并聚焦到违规格;
 *   · 仍然**不改值** —— 由用户自己决定改成什么。
 *   {@link selfInspQtyIssue} 是这条链路的结构化真源(code/fields/数值),
 *   {@link validateSelfInspQty} 保留旧的 {ok,message} 形状给既有调用/单测。
 *
 * ⚠ 这里是**唯一真源**:后端同一口径另有一份(Java,跨语言不共用),改规则要两边同改。
 */

/** 报错文案(= 显示层中文;模板/服务端同一句话,en 译名见 i18n/locales/en.js) */
export const SELF_INSP_QTY_MSG = Object.freeze({
  NEGATIVE: '数量不能为负数',
  PASS_GT_SEND: '合格数量不能大于送检数量',
  SUM_GT_SEND: '合格+不合格不能大于送检数量',
})

/** 违规码 → 涉及哪几格(纸面描红 + 聚焦用,2026-12-04「强制校验」) */
export const SELF_INSP_QTY_FIELDS = Object.freeze({
  NEGATIVE_PASS: Object.freeze(['合格数量']),
  NEGATIVE_FAIL: Object.freeze(['不合格数量']),
  PASS_GT_SEND: Object.freeze(['合格数量', '送检数量']),
  SUM_GT_SEND: Object.freeze(['合格数量', '不合格数量', '送检数量']),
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
  const issue = selfInspQtyIssue({ send, pass, fail })
  return issue ? { ok: false, message: issue.message } : { ok: true, message: '' }
}

/** 数量展示(去尾零):120.0000 → '120'、12.50 → '12.5'(与后端 trimZero 同观感) */
function qtyText(n) {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return ''
  return String(Math.round(Number(n) * 10000) / 10000)
}

/**
 * 三数量**结构化**校验结果(2026-12-04 用户口径「这个需要强制校验而不是作为单独一个提示」)。
 *
 * 与 {@link validateSelfInspQty} 同一套规则,多给三样东西,给"强制校验"用:
 *   · `code`   —— 违规码(NEGATIVE_PASS / NEGATIVE_FAIL / PASS_GT_SEND / SUM_GT_SEND);
 *   · `fields` —— 该描红哪几格({@link SELF_INSP_QTY_FIELDS});
 *   · 具体数值(send/pass/fail) —— 提示语里带上"合格 1 + 不合格 111 > 送检 1",用户不用自己算。
 *
 * @returns {null | {code: string, fields: readonly string[], message: string,
 *                   send: number|null, pass: number|null, fail: number|null}}
 */
export function selfInspQtyIssue({ send, pass, fail } = {}) {
  const s = qtyNum(send)
  const p = qtyNum(pass)
  const f = qtyNum(fail)
  const base = { send: s, pass: p, fail: f }

  // 负数:只看**填了值**的格子(空格子跳过)
  if (p !== null && p < 0) {
    return { ...base, code: 'NEGATIVE_PASS', fields: SELF_INSP_QTY_FIELDS.NEGATIVE_PASS, message: SELF_INSP_QTY_MSG.NEGATIVE }
  }
  if (f !== null && f < 0) {
    return { ...base, code: 'NEGATIVE_FAIL', fields: SELF_INSP_QTY_FIELDS.NEGATIVE_FAIL, message: SELF_INSP_QTY_MSG.NEGATIVE }
  }
  // 没填送检数量 ⇒ 上界无从判断,下面两条一律跳过
  if (s === null) return null

  // 空格子按 0 参与合计(只判"合计超送检",不判"空格子算错");1e-9 容差兜住 decimal(18,4) 的浮点误差
  const pv = p ?? 0
  const fv = f ?? 0
  if (pv - s > 1e-9) {
    return { ...base, code: 'PASS_GT_SEND', fields: SELF_INSP_QTY_FIELDS.PASS_GT_SEND, message: SELF_INSP_QTY_MSG.PASS_GT_SEND }
  }
  if (pv + fv - s > 1e-9) {
    return { ...base, code: 'SUM_GT_SEND', fields: SELF_INSP_QTY_FIELDS.SUM_GT_SEND, message: SELF_INSP_QTY_MSG.SUM_GT_SEND }
  }
  return null
}

/**
 * 结构化结果 → 带数字的人话提示(纸面行内红字 / 保存拦截 / 后端报错同口径)。
 * 例:「合格+不合格不能大于送检数量（合格 1 + 不合格 111 > 送检 1），请核对后再保存」
 * @param {ReturnType<typeof selfInspQtyIssue>} issue
 * @param {(s: string) => string} tt 翻译函数;不传则原样返回中文(单测用)
 */
export function selfInspQtyIssueText(issue, tt = (s) => s) {
  if (!issue) return ''
  if (issue.code === 'NEGATIVE_PASS') {
    return tt('合格数量不能为负数（当前：{p}）').replace('{p}', qtyText(issue.pass))
  }
  if (issue.code === 'NEGATIVE_FAIL') {
    return tt('不合格数量不能为负数（当前：{f}）').replace('{f}', qtyText(issue.fail))
  }
  if (issue.code === 'PASS_GT_SEND') {
    return tt('合格数量不能大于送检数量（合格 {p} > 送检 {s}），请核对后再保存')
      .replace('{p}', qtyText(issue.pass)).replace('{s}', qtyText(issue.send))
  }
  return tt('合格+不合格不能大于送检数量（合格 {p} + 不合格 {f} > 送检 {s}），请核对后再保存')
    .replace('{p}', qtyText(issue.pass ?? 0))
    .replace('{f}', qtyText(issue.fail ?? 0))
    .replace('{s}', qtyText(issue.send))
}
