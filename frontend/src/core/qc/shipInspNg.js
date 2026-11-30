/**
 * shipInspNg.js —— 出货检验「不合格 → 不合格品处理单」的来源/目标映射(2026-11-30 改版)。
 *
 * 2026-11-20~11-29 的旧实现:检验结论选成「不合格」的那一刻前端弹窗并调用
 * `POST /api/qc/shipInsp/ng` **立即建草稿**。
 *
 * 2026-11-30 用户口径:
 *   「出货检验（功能）和出货检验（表观）也需要实现当前的审批后才产生对应的不合格处理单,
 *     修改当前的实现方式,实现方式模仿当前的检验数据记录产生不合格处理单（来料）的实现模式。」
 * ⇒ 建单责任移到后端:审核 / 审批通过时由 `ButtonService.shipInspNgGenerate` 自动生成;
 *   前端不再在选「不合格」时建单,只负责在审批完成后显示「不合格品处理单」链接。
 *
 * 本文件只保留**纯映射/判据**,供纸面链接与单测使用;不要再把建单请求塞回前端。
 *
 * ⚠ 「不合格」是**存储数据键**(ADR-0001:数据键永远中文、不随语言变),显示层翻译由 tt() 负责;
 *   这里比对的就是库里的原值,不要换成译名。
 */

/** 有「不合格 → 处理单」链路的面板(纸面共用 QcProcInspSheet 的两张) */
export const SHIP_INSP_PANELS = ['QC_PROC_INSP', 'QC_ASM_INSP']

/**
 * 目标单据映射(2026-11-24 用户口径:「当前的功能就转向当前的不合格处理(制程),
 * 表观就转向不合格处理(成品)」):
 *   · 出货检验（功能）QC_PROC_INSP → 不合格品处理单(制程) QC_BHC;
 *   · 出货检验（表观）QC_ASM_INSP → 不合格品处理单(成品) QC_BHCP。
 * 两张处理单都带 出货检验单号 + 工单号 + 工单行号 + 批次号,产成品入库按这三键扣减不合格数量。
 */
export const NG_TARGETS = Object.freeze({
  QC_PROC_INSP: Object.freeze({ panel: 'QC_BHC', label: '不合格品处理单(制程)' }),
  QC_ASM_INSP: Object.freeze({ panel: 'QC_BHCP', label: '不合格品处理单(成品)' }),
})

/** 默认目标(制程)—— 旧调用点/接口未回目标时的兜底 */
export const NG_DISPOSITION_PANEL = NG_TARGETS.QC_PROC_INSP.panel

/** 该面板判不合格后对应哪张处理单;不在链路名单返回 null */
export function ngTargetOf(panelCode) {
  return NG_TARGETS[String(panelCode || '').trim()] || null
}

/** 检验结论的不合格数据键 */
export const NG_VERDICT = '不合格'

/** 本单检验结论是否判了不合格(空/历史自由文本一律不算) */
export function isNgVerdict(head) {
  return String(head?.['总结论'] ?? '').trim() === NG_VERDICT
}
