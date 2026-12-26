/**
 * railStatusTabs.js — 左栏「单据选择」上那排状态页签的**唯一真源**(2026-12-04 从 PanelxList 抽出)。
 *
 * 三处口径必须一致:① 前端画哪几个页签、默认停哪个;② 后端按页签键翻译成 WHERE;
 * ③ 用户看到的「完成/未完成」到底指什么。抽到纯数据模块 + 单测,是为了让第 ③ 条**写死在一个地方**,
 * 而不是散在 17k 行的 PanelxList 里靠人记。
 *
 * 【谁来过滤】过滤在**后端**(左栏是 50 条/页的后端分页,前端只过滤当前页 = 骗人):
 *   前端只把当前页签键塞进 condition 控制键 `_statusTab`,后端 QueryService 按面板分档翻译:
 *   · 检验单族(QC_PROC_INSP / QC_ASM_INSP / QC_FIRST_INSP)→ `STATUS_TAB_PANELS`,`done|todo|all`;
 *   · 订单族(PU_ORDER / SO_ORDER / SUPPLIER_PU_ORDER)→ `ORDER_TODO_PANELS`,只认 `todo|all`。
 *
 * 【两族为什么不能共用一套】检验单的「已完成」= **已审核**(shr 非空,因为这类单据审完就算完);
 *   订单的「完成」= **金蝶把单关掉**(erp_close_state='S'),与审核是两件事 —— 把检验单那套套到订单上,
 *   「未完成」会退化成"只剩草稿",与订单语义相反。故订单族单开一档:
 *   **未完成 = 已审核 且 金蝶未关单**;草稿 / 已完成 / 已中止只在「全部」里出现。
 */

/** 检验单族:三个页签(顺序即渲染顺序,首项 = 打开页面默认选中) */
const INSPECTION_TABS = Object.freeze([
  { key: 'todo', label: '未完成' },
  { key: 'done', label: '已完成' },
  { key: 'all', label: '全部' },
])

/**
 * 订单族:两段页签(2026-12-04 用户口径)。
 *
 * <p>用户原话:「采购订单和销售订单要做成已完成和已审核的过滤。因为他们是拉取的已审核的数据。」
 * 追问确认:页签只要两段「未完成 / 全部」,**已完成塞进全部**;草稿默认也看不见(只在全部里)。
 */
const ORDER_TABS = Object.freeze([
  { key: 'todo', label: '未完成' },
  { key: 'all', label: '全部' },
])

/**
 * 检验数据记录(QC_INSP_REC,2026-12-16 用户口径)两段页签:
 *   · 待处理 = **未提交(草稿)与待审批(审批中/待二级审批…)** = 还没审完的单;
 *   · 全部   = **已审核与待处理** = 一切非作废单据(与「未完成/全部」同一套 done/todo 过滤)。
 * 与订单族的两段差别只在**文案**与语义侧重:后端都走 `STATUS_TAB_PANELS` 的 todo = NOT done
 * (shr 为空且未归档/生效/关单),故这里只登记文案,不改后端 done/todo 判据。
 */
const PENDING_TABS = Object.freeze([
  { key: 'todo', label: '待处理' },
  { key: 'all', label: '全部' },
])

const SELF_REPORT_TABS = Object.freeze([...PENDING_TABS, { key: 'legacy', label: '历史制程' }])

export const RAIL_STATUS_TABS = Object.freeze({
  // 出货检验单功能(2026-11-10 首开)+ 出货检验表观(2026-11-12 用户口径「这个页签也为当前的出货检验表观增加」)
  QC_PROC_INSP: INSPECTION_TABS,
  QC_ASM_INSP: INSPECTION_TABS,
  // 首件检验单(2026-11-13 用户口径「为当前的首件检验单也增加这三个页签」)
  QC_FIRST_INSP: INSPECTION_TABS,
  // 订单族(2026-12-04):采购订单 / 销售订单 / 供应商采购打印(副本面板,状态行记在源面板名下)
  PU_ORDER: ORDER_TABS,
  SO_ORDER: ORDER_TABS,
  SUPPLIER_PU_ORDER: ORDER_TABS,
  // 检验数据记录(2026-12-16):待处理(未提交与待审批) / 全部(已审核与待处理)
  QC_INSP_REC: PENDING_TABS,
  QC_SELF_INSP_REC: SELF_REPORT_TABS,
})

/** 本面板要画的页签(未登记 = 空数组 ⇒ DocSelectRail 不渲染页签条,与改动前完全一致)。 */
export function railTabsOf(panelCode) {
  return RAIL_STATUS_TABS[String(panelCode || '')] || []
}

/** 默认页签 = 登记表的**第一项**(数组顺序即默认,2026-11-11 用户口径「把未完成放在最左侧作为默认选项」)。 */
export function railDefaultTab(panelCode) {
  const tabs = railTabsOf(panelCode)
  return tabs.length ? tabs[0].key : 'all'
}

/** 订单族(后端 ORDER_TODO_PANELS 同一份名单;单测钉住两边不许漂移) */
export const ORDER_TAB_PANELS = ['PU_ORDER', 'SO_ORDER', 'SUPPLIER_PU_ORDER']

/** 检验单族(后端 STATUS_TAB_PANELS 同一份名单) */
export const INSPECTION_TAB_PANELS = ['QC_PROC_INSP', 'QC_ASM_INSP', 'QC_FIRST_INSP']

/** 待处理/全部族(后端 STATUS_TAB_PANELS 同一份名单;2026-12-16 检验数据记录) */
export const PENDING_TAB_PANELS = ['QC_INSP_REC', 'QC_SELF_INSP_REC']
