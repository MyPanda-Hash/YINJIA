/**
 * 检验数据记录明细表（自制）(QC_SELF_INSP_REC_DETAIL) —— 列表页呈现契约,**唯一真源**。
 *
 * 【这张表是什么】一行 = 一条「检验数据记录（自制）」(ZZJY-…)；
 * 后端视图 dbo.v_qc_self_insp_rec_detail 把 来源制程记录 / 子批次 / 三数量 / 检验结论 /
 * 入库单 / 不合格品处理单 摊平在一行上，见 tools/migrate-selfmade-insp-rec-detail-20261205.sql。
 * 面板是 flat 只读报表(yj_panel.page_size=50，单号日期倒序，查询区默认收起)。
 *
 * 【与来料「检验数据记录明细表」同构】来料那份的契约在 qcInspRecDetail.js；
 * 本文件是自制版，**不 import 来料那份**（来料是只读参照，不因本页改造被牵连）。
 * 来源单号按单号前缀区分采购检验与历史制程。
 *
 * 【为什么目标写在常量里】跳转目标 = 另一张面板/页面的编码，属于前端路由知识；
 * 权限闸门也必须与导航同一真源，不能每个调用点各写一份 if。纯函数(不碰 vue/router)，有单测。
 */
import { QC_STATUS_DONE } from './qcCatalogColumns.js'
import { canViewPanel } from '../auth/panelAccess.js'

/** 面板编码(与 yj_panel.panel_code 一致) */
export const QC_SELF_REC_DETAIL_PANEL = 'QC_SELF_INSP_REC_DETAIL'

/**
 * 可点跳转的单号列(字段标签 = 视图列名 = 报表列 prop) → 目标。
 * kind: 'panel' = /panelx/list/<target>?docNo=；'route' = 自定义页(target 即 path)。
 */
export const QC_SELF_REC_LINKS = Object.freeze({
  检验数据记录单号: Object.freeze({ kind: 'panel', target: 'QC_SELF_INSP_REC', title: '检验数据记录（自制）' }),
  来源单号: Object.freeze({ kind: 'route', target: '/rd/selfmadeEntry', panel: 'RD_SELFMADE', title: '制程记录录入' }),
})

/** 采购自制报告用来料检验单号作为来源；历史制程号仍走原入口。 */
export function isSelfPurchaseSource(no) {
  return String(no ?? '').trim().startsWith('IJ')
}

export const SELF_PURCHASE_PATH = '/panelx/list/QC_SELF_INSP'

export function selfCatalogActionRow(row) {
  if (!isSelfPurchaseSource(row?.检验单号) || !row.目录行id || row.检验状态 === QC_STATUS_DONE) return null
  return { ...row, id: row.目录行id }
}

/** 该列是不是可跳转的单号列；是则返回目标配置，否则 null */
export function selfRecDetailLink(panelCode, prop) {
  if (String(panelCode ?? '').trim() !== QC_SELF_REC_DETAIL_PANEL) return null
  return QC_SELF_REC_LINKS[String(prop ?? '').trim()] || null
}

/**
 * 点单号 → 跳转目标(过面板查看权)。
 * @param {{isAdmin?:boolean, visiblePanels?:string[]}|null|undefined} user
 * @param {string} prop 列名
 * @param {string} no 单号
 * @returns {{ok:boolean, kind:string, path:string|null, query:object, reason:string, title:string}}
 */
export function selfRecJumpTarget(user, prop, no) {
  const key = String(prop ?? '').trim()
  const v = String(no ?? '').trim()
  const cfg = key === '来源单号' && isSelfPurchaseSource(v)
    ? { kind: 'panel', target: 'QC_INSP', path: SELF_PURCHASE_PATH, title: '来料检验单（自制）' }
    : QC_SELF_REC_LINKS[key]
  const base = { ok: false, kind: '', path: null, query: {}, reason: '', title: '' }
  if (!cfg) return { ...base, reason: 'unknown-column' }
  if (!v) return { ...base, reason: 'empty' }
  const panel = cfg.kind === 'panel' ? cfg.target : cfg.panel
  if (!canViewPanel(user, panel)) return { ...base, kind: cfg.kind, title: cfg.title, reason: 'no-permission' }
  return {
    ok: true,
    kind: cfg.kind,
    path: cfg.path || (cfg.kind === 'panel' ? `/panelx/list/${cfg.target}` : cfg.target),
    query: { docNo: v },
    reason: '',
    title: cfg.title,
  }
}
