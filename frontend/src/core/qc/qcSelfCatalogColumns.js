/**
 * 待检验目录（自制）QC_SELF_CATALOG —— 纸张控制列表的列定义,**唯一真源**。
 *
 * 【与来料待检验目录同构】QC_CATALOG 的列定义在 qcCatalogColumns.js;本文件是自制版,
 * 两者**不互相 import**(来料是只读参照,不能被本页改造牵连)。
 * 【为什么 label = key】yj_field.col_name 就是视图列名,前端直接用中文列名当数据键,
 * 后端 labelsToCols 能原样对上,不会丢库。
 * 【表结构来源】tools/migrate-selfmade-insp-catalog-doc-20261205.sql 的视图 v_qc_self_catalog:
 *   检测物料类别 | 物料名称 | 物料编码 | 主批次 | 送检数量 | 检验状态 | 是否合格 | 检验数据记录单号 | 来源单号
 *   来料末两列是「检验单号 + 检验数据记录单号」;自制没有检验单,末两列 = 「检验数据记录单号 + 来源单号(制程记录)」。
 */

/** 面板编码(与 yj_panel.panel_code 一致) */
export const QC_SELF_CATALOG_PANEL = 'QC_SELF_CATALOG'

/** 表头分组标签(跨列) */
export const QC_SELF_CATALOG_GROUP_LABEL = '检验记录目录'

/** 纵向合并的列(类别整块 / 物料名称+编码) */
export const QC_SELF_CATALOG_MERGE_KEYS = Object.freeze(['检测物料类别', '物料名称'])

/** 列定义:label=表头显示名,key=数据键(本表同名),width=Excel 列宽(ch) */
export const QC_SELF_CATALOG_COLUMNS = Object.freeze([
  { label: '检测物料类别', key: '检测物料类别', width: 14 },
  { label: '物料名称', key: '物料名称', width: 18 },
  { label: '物料编码', key: '物料编码', width: 14 },
  { label: '主批次', key: '主批次', width: 12, group: QC_SELF_CATALOG_GROUP_LABEL },
  { label: '送检数量', key: '送检数量', width: 9, group: QC_SELF_CATALOG_GROUP_LABEL },
  { label: '检验状态', key: '检验状态', width: 11, group: QC_SELF_CATALOG_GROUP_LABEL },
  { label: '是否合格', key: '是否合格', width: 9, group: QC_SELF_CATALOG_GROUP_LABEL },
  { label: '检验数据记录单号', key: '检验数据记录单号', width: 17, group: QC_SELF_CATALOG_GROUP_LABEL, link: 'rec' },
  { label: '来源单号', key: '来源单号', width: 16, group: QC_SELF_CATALOG_GROUP_LABEL, link: 'src' },
])

/** 检验状态两态(与视图、来料目录同词) */
export const QC_SELF_STATUS_DOING = '正在检验中'

/** Excel 导出用:表头行 = 列显示名 */
export function exportHeaderRow() {
  return QC_SELF_CATALOG_COLUMNS.map((c) => c.label)
}

/** Excel 导出用:一行数据按列定义取值 */
export function exportRow(row) {
  return QC_SELF_CATALOG_COLUMNS.map((c) => (row && row[c.key] != null ? row[c.key] : ''))
}
