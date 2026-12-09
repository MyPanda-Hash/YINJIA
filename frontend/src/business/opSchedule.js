/**
 * opSchedule.js — 工序「不参与排产」行的前后端共用口径(2026-12-08 用户口径)
 *
 * 用户口径(原话):
 *   「这个工序不需要排产,只需要实现报工和选择初始的排产线。而不会实际出现在这个工单排产的排产路线中。」
 * 后端在 routeSteps 的每道工序上带 `不排产`(读 bs_op.参与排产),本模块只负责把它拆成两组:
 *   · scheduled   —— 排产弹窗表格里要逐道选线/排日期的工序(成型/切炭/组装…);
 *   · unscheduled —— 只报工、只选「初始排产线」的工序(投料),不进路线表、不排计划日期。
 *
 * 数据键中文(与 routeSteps 一致,永不翻译);`不排产` 兼容 boolean / 1 / '1' / 'Y' 几种序列化形态。
 */

/** 这道工序是否不参与排产(投料)。缺省 false = 普通排产工序。 */
export function isUnscheduled(row) {
  const v = row && row['不排产']
  return v === true || v === 1 || v === '1' || v === 'Y' || v === 'true'
}

/**
 * 把弹窗的工序行拆成「参与排产 / 不参与排产」两组(保持原顺序)。
 * @param {Array<object>} rows routeSteps 映射后的工序行
 * @returns {{ scheduled: Array<object>, unscheduled: Array<object> }}
 */
export function splitRows(rows) {
  const scheduled = []
  const unscheduled = []
  for (const r of Array.isArray(rows) ? rows : []) {
    if (r == null || typeof r !== 'object') continue
    if (isUnscheduled(r)) unscheduled.push(r)
    else scheduled.push(r)
  }
  return { scheduled, unscheduled }
}

/**
 * 不排产工序里还没选「初始排产线」的工序名(提交前点名用)。
 * @param {Array<object>} unscheduledRows splitRows().unscheduled
 * @returns {string[]}
 */
export function missingInitialLines(unscheduledRows) {
  return (Array.isArray(unscheduledRows) ? unscheduledRows : [])
    .filter((r) => !String((r && r['生产线']) || '').trim())
    .map((r) => String(r['工序'] || '').trim())
    .filter(Boolean)
}

/**
 * 提交给后端的「步骤」:全部工序都要带线(后端要求逐道对齐),但不排产工序**不传计划日期**
 * (后端按不排产处理:不排计划日期、不占日期链)。
 * @param {Array<object>} rows routeSteps 映射后的全部工序行
 * @returns {Array<{工序, 生产线, 计划开工日期?, 计划完工日期?}>}
 */
export function toSubmitSteps(rows) {
  return (Array.isArray(rows) ? rows : []).map((r) => {
    const out = { 工序: r['工序'], 生产线: r['生产线'] }
    if (!isUnscheduled(r)) {
      out['计划开工日期'] = r['计划开工日期'] || undefined
      out['计划完工日期'] = r['计划完工日期'] || undefined
    }
    return out
  })
}
