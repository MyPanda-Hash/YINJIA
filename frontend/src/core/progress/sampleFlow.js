/**
 * sampleFlow.js —— 样品进度跟踪（2026-11-18 用户口径，Excel #9；2026-11-20 双外部面板）
 *
 * 用户原话：「设置类似产品文件列表的进度展示，提取样品单编号、客户名称、下单日期、审核人、确认人，
 *   字段填充列标题。同时需要列标题加一项进度描述……销售填写申请单之后可到此列表查询样品进展，
 *   可以看到到几级审核了」。
 * 2026-11-20 追加：「样品追踪应该是追踪外部的两个样品面板，现在只是一个，
 *   加上在这个界面可以切换分别追踪这两个外部的单据」。
 *
 * 【本模块只做纯逻辑，不碰网络】
 *   后端 `/px/sampleFlow?panel=` 只回**原始标记**（pending / approve_node / archived / canceled）与
 *   头表字段；节点文案在这里推导 —— 以后改口径（比如加"待销售确认"）只动这一处，不用重编 jar。
 *
 * 【面板】两个外部样品单，接口同契约、页面同一套渲染/筛选：
 *   · RD_SAMPLE_EXT 外部-开发样品单（两级审批：提交 → 一级审核 → 二级确认 → 归档）
 *   · RD_SAMPLE_ND  外部-非开发样品单（一级审批：提交 → 审核；没有「确认」节点）
 *
 * 【节点口径】与审批流一一对应（RD_SAMPLE_EXT：提交 → 一级审核 → 二级确认 → 已审核）：
 *   已作废 canceled='Y'            → 已作废（优先判，作废单不该显示成"进行中"）
 *   修改申请、删除申请、修改中、审批中等按单据状态优先于归档。
 *   已归档 archived='Y'            → 已完成（ND 的"已审核"由后端映射成该标记）
 *   已签 signed='Y' 且未归档        → 已审核（2026-11-20 报障根因：EXT 二级通过后是
 *                                    pending='N' + shr 有值 + archived 通常仍为 'N'，此前落到"草稿"）
 *   pending='Y' 且 approve_node≥2  → 待二级确认（一级已过，等二级签核；**ND 没有二级**）
 *   pending='Y' 且 approve_node<2  → 待一级审核
 *   其余                            → 草稿
 *
 * signed 由后端按 {@code pending='N' AND shr IS NOT NULL} 下发（见 QueryService.sampleFlowRows），
 * 不用纸面「审核人/确认人」判断：弃审只清 yj_doc_status，不清纸面落款（ButtonService.unaudit），
 * 拿头表签名会直接把弃审单误判成"已审核"。
 */

/** 外部-开发样品单（两级审批；不传 panel 时的默认面板，保持旧链接/旧调用兼容） */
export const SAMPLE_PANEL_EXT = 'RD_SAMPLE_EXT'
/** 外部-非开发样品单（一级审批：没有「确认」节点，确认人恒空） */
export const SAMPLE_PANEL_ND = 'RD_SAMPLE_ND'

/**
 * 可切换的面板（顺序即页面切换顺序）。
 * singleLevel = 单级审批 ⇒ 节点推导不认 approve_node≥2，KPI「待二级确认」恒 0。
 */
export const SAMPLE_PANELS = [
  { code: SAMPLE_PANEL_EXT, label: '外部-开发样品单', singleLevel: false },
  { code: SAMPLE_PANEL_ND, label: '外部-非开发样品单', singleLevel: true },
]

/** 面板码归一：只认 ND，其余（不传/脏值/旧链接）落回 EXT */
export function normalizeSamplePanel(panel) {
  const p = String(panel == null ? '' : panel).trim().toUpperCase()
  return p === SAMPLE_PANEL_ND ? SAMPLE_PANEL_ND : SAMPLE_PANEL_EXT
}

/** 该面板是不是单级审批（ND） —— 节点/KPI 共用这一处判定 */
export function isSingleLevelPanel(panel) {
  return normalizeSamplePanel(panel) === SAMPLE_PANEL_ND
}

/**
 * 点单号要去哪个面板 —— 必须跟着**当前选中的面板**走：
 * EXT → RD_SAMPLE_EXT，ND → RD_SAMPLE_ND（不能写死 EXT，否则在非开发单页点开的是开发单列表）。
 *
 * ⚠ 用 `?docNo=` 而不是 `?focus=`（2026-11-20 报障根因）：
 *   focus 是「在**当前已加载的列表**里按下标定位」，但进度页的清单和单据列表的可见范围并不相同
 *   （RD_SAMPLE_EXT 非管理员只看本人 + 列表无条件排除作废单 + 列表分页），
 *   目标不在当前列表时 focus 永远命中不了 ⇒ 停在第 1 张单，用户观感「点了没反应」。
 *   docNo 是列表页既有的「按单号定向打开」口子（applyDocNoQuery → 条件 _docNo），
 *   先过滤再显示那张单，不受分页/页签影响 —— 消息中心/跨面板跳转同一套写法。
 *
 * @returns {{path: string, query: {docNo: string}}} 与 router.push 的参数同构
 */
export function sampleDocRoute(panel, docNo) {
  return {
    path: `/panelx/list/${normalizeSamplePanel(panel)}`,
    query: { docNo: String(docNo == null ? '' : docNo).trim() },
  }
}

/** 节点键 → 文案（文案走 tt()，键本身稳定） */
export const SAMPLE_NODE_TEXT = {
  void: '已作废',
  stopped: '已中止',
  deleting: '删除申请中',
  modifyRequest: '修改申请中',
  modifying: '修改中',
  done: '已完成',
  signed: '已审核',
  l2: '待二级确认',
  l1: '待一级审核',
  draft: '草稿',
}

/** 节点键 → 序号（用于排序/着色；作废排最后） */
export const SAMPLE_NODE_ORDER = { draft: 1, l1: 2, l2: 3, signed: 4, done: 5, modifyRequest: 6, modifying: 7, deleting: 8, stopped: 9, void: 10 }

/** 由一行原始数据推出节点键（panel 省略 = EXT 两级口径，兼容旧调用） */
export function sampleNodeOf(row, panel) {
  const r = row || {}
  if (String(r.canceled || '').toUpperCase() === 'Y') return 'void'
  // 服务端已按详情页 docStatus 推导，申请/修改期间仍可能保留旧归档标记。
  const override = ['stopped', 'deleting', 'modifyRequest', 'modifying'].find(key => SAMPLE_NODE_TEXT[key] === r.单据状态)
  if (override) return override
  if (String(r.pending || '').toUpperCase() === 'Y') {
    // 单级审批（ND）没有二级节点：pending 一律算「待一级」，脏数据 approve_node=2 也不会冒出"待二级"
    if (isSingleLevelPanel(panel)) return 'l1'
    return Number(r.approve_node || 0) >= 2 ? 'l2' : 'l1'
  }
  if (String(r.archived || '').toUpperCase() === 'Y') return 'done'
  // pending 已结束 + 审批人已签（yj_doc_status.shr 有值）但 archived 未置
  // ⇒ 已审核（EXT 不在 DOC_ARCHIVE_PANELS，二级通过后 archived 通常仍为 'N'；
  //   只有「修改并保存」等闭环才会置 'Y'，那种单由上面的 done 分支优先处理）。
  if (String(r.signed == null ? '' : r.signed).toUpperCase() === 'Y' || r.signed === true) return 'signed'
  return 'draft'
}

/** 节点键 → 文案（未翻译原文；渲染层请套 tt()） */
export function sampleNodeText(row, panel) {
  return SAMPLE_NODE_TEXT[sampleNodeOf(row, panel)] || SAMPLE_NODE_TEXT.draft
}

/**
 * 顶部四个计数：全部 / 待一级 / 待二级 / 已完成（作废单不计入"全部"；ND 待二级恒 0）。
 * 「已完成」= 已归档 done + 已审核 signed（审批已走完、只是 archived 未置）——
 * 否则列里显示「已审核」的单不进已完成，KPI 与列就对不上（2026-11-20 报障）。
 */
export function sampleKpisOf(rows, panel) {
  const list = Array.isArray(rows) ? rows : []
  let l1 = 0
  let l2 = 0
  let done = 0
  let total = 0
  for (const r of list) {
    const node = sampleNodeOf(r, panel)
    if (node === 'void') continue
    total += 1
    if (node === 'l1') l1 += 1
    else if (node === 'l2') l2 += 1
    else if (node === 'done' || node === 'signed') done += 1
  }
  return { total, l1, l2, done }
}

export const SAMPLE_FLOW_FIELDS = ['全部字段', '样品单编号', '客户名称', '审核人', '确认人', '当前节点', '进度描述', '下单日期', '尺寸要求']

// 尺寸支持常见乘号和全角输入。逐项比较，避免拼接两个规格产生跨行误命中。
function dimensionKey(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, '').replace(/[×*]/g, 'x')
}

export function matchesSampleSize(row, field, keyword) {
  if (field && field !== '全部字段' && field !== '尺寸要求') return false
  const key = dimensionKey(keyword)
  return !!key && String(row?.尺寸要求 ?? '').split('\n').some(size => dimensionKey(size).includes(key))
}

/** 字符串查询兼容旧调用，未选择字段时检索全部（含隐藏尺寸）。 */
export function filterSampleRows(rows, opt) {
  const list = Array.isArray(rows) ? rows : []
  const { field, keyword, panel } = typeof opt === 'string' ? { keyword: opt } : (opt || {})
  const k = String(keyword ?? '').trim().toLowerCase()
  if (!k) return list
  const keys = { 样品单编号: '单据编号', 下单日期: '单据日期' }
  const fields = !field || field === '全部字段' ? SAMPLE_FLOW_FIELDS.slice(1) : [field]
  return list.filter(row => fields.some(f => {
    if (f === '尺寸要求') return matchesSampleSize(row, f, k)
    const value = f === '当前节点' ? sampleNodeText(row, panel) : row?.[keys[f] || f]
    return String(value ?? '').toLowerCase().includes(k)
  }))
}
