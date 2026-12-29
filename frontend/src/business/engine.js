import { defineAsyncComponent } from 'vue'

// 手机页面和入库单中的弹窗共用同一个组件。面板引擎只挂载注入的视图。
import { finishRequestId } from './finishLabel.js'
export async function reverseFinishBin(kind, original, 撤销原因, 确认未发货) {
  return unwrapStrict(await request.post('/px/finishBin/' + kind, { 请求号: finishRequestId(), 原作业单号: original, 撤销原因, 确认未发货 }))
}
export const FinishBinView = defineAsyncComponent(() => import('@/views/mobile/FinishBin.vue'))
export const FinishLabelView = defineAsyncComponent(() => import('@/views/mobile/MobileFinishLabel.vue'))
import request from '@core/request'
import { unwrap, unwrapStrict, errMsg } from '@core/panel-engine'
import { isApprovalDecision } from '@core/panel/approvalAction.js'
import { affectsPortal, notifyPortalRefresh } from './portalRefresh.js'
import { fetchAllRows } from './pagedQuery.js'
import { withMixBomLabels } from './mixBomLabels.js'
import { withOverallSize } from '@core/views/prodPickCarry.js'
// 参照弹窗「显示哪几列」的判据（纯函数,单测见 core/ref/refColumns.test.js）
import { pickRefColumns } from '@core/ref/refColumns'
import { filterRefRows } from '@core/ref/filterRefRows.js'

// 通用层函数继续对外导出（保持既有调用方兼容）
export { unwrap, unwrapStrict, errMsg }

/**
 * 财务字段十进制四舍五入，修正 15.5 * 1.13 = 17.514999... 一类二进制浮点边界。
 *
 * 实现落在 `@core/panel/calcRules`(与明细自动计算求值器同处,后端 CalcRuleService.round 逐位对齐);
 * 这里只是运行时契约(panel-runtime REQUIRED_METHODS)的一站式再导出,不再留第二份实现。
 */
export { roundDecimal } from '@core/panel/calcRules'

/**
 * 纸质单据/标签打印(固定版式)——面板 runtime 契约的一站式再导出。
 * core 视图不再直接 import `@/business/print-formats`,统一经 usePanelRuntime() 取。
 */
export {
  printPuOrder, printPuOrderNoAmount, printQcReturn,
  printProductCards, printLocationCards, printProductionTask, woQrText,
  // 合单送货单(2026-12-07):N 张同供应商采购订单合打一张送货单,行带来源订单号与赠品数量
  printPuDeliveryNoteMerged,
} from './print-formats'
/**
 * 出货单(2026-11-28):销售出库单的对外联单 —— 同一物料合成一行、批号进「备注」。
 * 版式与取数在 business/shipNote.js(纯函数 + 单测),这里只做运行时契约的再导出。
 */
export { printShipNote, shipNoteRows, shipNoteHtml } from './shipNote'

// 数据访问固定为 SQL 后端：/api/px/* -> Spring Boot -> SQL Server HSDZ_MES（YINJIA-MES）。

const APPROVAL_WORKFLOW_ACTIONS = ['提交审批', '审批通过', '审批驳回', '审批情况', '弃审']
/**
 * 兼容历史面板配置：审批面板只保留一个审批组，主按钮直接提交审批。
 * 后端也会执行同样的归一化，这里兼容数据库中的旧配置。
 */
export function normalizeApprovalGroups(rawGroups, forceWorkflow = false) {
  const groups = Array.isArray(rawGroups) ? rawGroups : []
  const hasWorkflow = forceWorkflow
    || groups.some((group) => (group.actions || group.items || []).includes('提交审批'))
  if (!hasWorkflow) {
    return groups.map((group) => ({
      ...group,
      actions: [...new Set((group.actions || group.items || []).map((action) => (
        action === '驳回审批' ? '审批驳回' : action
      )))],
    }))
  }

  const result = []
  let approvalGroup = null
  let insertAt = -1
  // 审批组归一时保留附加动作(如后端生成的直接「审核」),排在工作流固定动作之后
  const extras = []
  for (const group of groups) {
    const actions = group.actions || group.items || []
    const isWorkflowGroup = actions.includes('提交审批')
      || (['审核', '审批', '审批情况', '弃审'].includes(group.name)
        && actions.some((action) => ['审核', ...APPROVAL_WORKFLOW_ACTIONS, '驳回审批'].includes(action)))
    if (isWorkflowGroup) {
      if (insertAt < 0) insertAt = result.length
      approvalGroup ||= group
      for (const action of actions) {
        const normalized = action === '驳回审批' ? '审批驳回' : action
        if (!APPROVAL_WORKFLOW_ACTIONS.includes(normalized) && !extras.includes(normalized)) extras.push(normalized)
      }
      continue
    }
    result.push({
      ...group,
      actions: [...new Set(actions.map((action) => (action === '驳回审批' ? '审批驳回' : action)))],
    })
  }
  result.splice(insertAt < 0 ? result.length : insertAt, 0, {
    ...(approvalGroup || {}),
    name: '审批',
    actions: [...APPROVAL_WORKFLOW_ACTIONS, ...extras],
  })
  return result
}

function normalizeApprovalConfig(config) {
  if (!config?.metadata) return config
  return {
    ...config,
    metadata: {
      ...config.metadata,
      buttonGroups: normalizeApprovalGroups(config.metadata.buttonGroups),
    },
  }
}

function normalizeApprovalPayload(payload) {
  if (!payload) return payload
  return {
    ...payload,
    buttonGroups: normalizeApprovalGroups(payload.buttonGroups),
  }
}

// ==================== 单单据面板（metadata.singleDoc）：参照展平 ====================
// 列表/表单查询返回 1 张单据行（form_no=面板名，明细在 detail.<tabKey>）；
// 参照弹窗需把明细行展平后在前端应用 filter/keyword（单据行顶层无明细字段，后端过滤不到明细）

// ==================== 参照字段：弹窗拉取面板数据（开发约束十一-1） ====================
// 字段约定：{ dataType: '参照', refPanel, refField, displayField, filter, refMap, refMulti, refColumns }
// 交互：点击参照字段 → 弹窗展示 refPanel 面板数据列表 → 勾选行 → 确定导入（值写 refField，refMap 带出其他字段）
// 兼容两种字段形态：原始配置字段（refPanel/refField/...）与 meta 字段的 ref（panel/field/display/...）

function normRef(r) {
  if (!r) return {}
  const src = r.ref && typeof r.ref === 'object' ? r.ref : r
  return {
    dataType: '参照',
    refPanel: src.panel || src.refPanel,
    refField: src.field || src.refField,
    displayField: src.display || src.displayField,
    filter: src.filter,
    refMap: src.map || src.refMap,
    refMulti: src.multi || src.refMulti,
    refColumns: src.columns || src.refColumns,
  }
}

// ===== 参照面板配置 / 行数 记忆化(2026-09-28 性能修复)=====
// 为什么:参照辅助函数是按**字段**调用的 —— 同一个引用面板会被反复取配置与行数。
//   实测(生产构建)切换 QC_RECV:getPanelConfig 18 次(自身 1 + GFDA 17)、queryFormDataList 35 次,
//   而该面板不同的参照面板只有 1 个 ⇒ 纯浪费,且直接拉长切换耗时(网络相位 ~1s)。
// 失效策略(两级 TTL,不改变"刷新面板即重算"的既有语义):
//   · 参照面板**配置** 5 分钟(结构很少变,缓存的是 Promise 所以并发也只发一次请求);
//   · 参照**行数** 30 秒(数据会变,影响 ≤20 弹窗 / >20 下拉的模式判定);
//   · 需要立即重算时调用 invalidateRefCache()。
const REF_CFG_TTL = 5 * 60 * 1000
const REF_CNT_TTL = 30 * 1000
const REF_ROWS_TTL = 30 * 1000
const refCfgCache = new Map() // refPanel -> { at, promise }
const refCntCache = new Map()
const refRowsCache = new Map() // refPanel|filter|keyword|pageSize -> { at, promise }

function memoRef(map, key, ttl, loader) {
  const hit = map.get(key)
  const now = Date.now()
  if (hit && now - hit.at < ttl) return hit.promise
  const promise = loader().catch((e) => {
    map.delete(key) // 失败不缓存,下次重试
    throw e
  })
  map.set(key, { at: now, promise })
  return promise
}

/** 引用面板的配置(按 refPanel 记忆化:同一引用面板在一次切换里只发一次请求) */
export function getRefPanelConfig(refPanel) {
  if (!refPanel) return Promise.resolve(null)
  return memoRef(refCfgCache, refPanel, REF_CFG_TTL, () => getPanelConfig(refPanel))
}

/** 清空参照缓存(不传参清全部;面板刷新/字段变更后需要立即重算时调用) */
export function invalidateRefCache(refPanel) {
  if (refPanel) {
    refCfgCache.delete(refPanel)
    refCntCache.delete(refPanel)
    for (const k of [...refRowsCache.keys()]) if (k.startsWith(refPanel + '|')) refRowsCache.delete(k)
  } else {
    refCfgCache.clear()
    refCntCache.clear()
    refRowsCache.clear()
  }
}

// 引用面板名称（弹窗标题）：异步取 SQL 后端面板配置
export async function refPanelName(field) {
  const r = normRef(field)
  try {
    const cfg = await getRefPanelConfig(r.refPanel)
    return (cfg && cfg.metadata && cfg.metadata.panelName) || r.refPanel
  } catch (e) {
    return r.refPanel
  }
}

// 弹窗表格列：优先字段 refColumns，其次引用面板的**表头字段**，再退网格列，最后 refField/displayField
//
// ⚠ 2026-10-30 修（用户报障「产品文件里面的面板点击选择框的弹窗都没有显示信息」）：
//   原实现直接取 `panelPageDto.tablePages[0].gridTabs[0].columns` —— 那一份按后端
//   PanelConfigService 的定义是**明细列**（`fieldsAt("detail")`），而本弹窗的数据来自
//   `queryFormDataList`，返回的是**单据头行**。两者不同源 ⇒ 每格都取不到值，弹窗整片空白
//   （实测：产品信息表 2026-10-29 新增 BOM 明细列后，只剩前端造的「开发状态」有值）。
// ⚠ 2026-11-01 再修（用户报障「工序报工单的选择…只有备注列」）：上面那次把"优先表头字段"
//   写成了无条件，但**档案(archive)面板**的 dataSchema 恒为规范占位「备注」，参照行却是
//   明细展平行 ⇒ 所有档案参照（工序/职员/客户/商品…）弹窗只剩一列「备注」。判据因此按
//   `metadata.singleDoc` 分流（单单据/档案取网格列，普通单据取表头），两处都在
//   `@core/ref/refColumns` 的纯函数里（单测 9 条钉住优先级）。
export async function refColumns(field) {
  const r = normRef(field)
  if (r.refColumns && r.refColumns.length) return r.refColumns
  let cfg = null
  try {
    cfg = await getRefPanelConfig(r.refPanel)
  } catch (e) {
    /* SQL 后端无该面板时使用兜底列 */
  }
  return pickRefColumns(cfg, r)
}

/** 参照过滤值里的 `$字段` 占位 → 取**本行**该字段的值(用于「仓位随仓库收窄」这类级联)。
 *  例:yj_field.ref_filter = `仓库=$仓库` ⇒ 本行的「仓库」值即候选集的仓库条件。
 *  未给行上下文、或该字段为空 ⇒ 返回 null,调用方据此判「无候选」(先选上级字段)。 */
function resolveFilterValue(expected, row) {
  if (typeof expected === 'string' && expected.startsWith('$')) {
    const key = expected.slice(1)
    const v = row?.[key]
    return v === undefined || v === null || String(v).trim() === '' ? null : String(v)
  }
  return expected
}

// 拉取引用面板数据（SQL 后端）
// skipAuditFilter(2026-11-01):调用方声明「不要自动加『单据状态=已审核』候选过滤」。
//   背景:纸面单据(不合格报告 QC_BHG / 不合格品处理单 QC_BHC 等)的表头「单据状态」是**历史遗留列**,
//   MES 侧从不维护(真源 yj_doc_status,列表/纸面显示的是派生值);实测 qc_proc_insp_head 433 张单只有
//   1 张写着「已审核」⇒ 一加该过滤,「关联制程检验单」的候选就只剩 1 条,等于不可用。
//   弹窗里仍按派生状态显示「单据状态」列,由用户自己认单。仅 DocSheet 纸面格子(refAllStatus)显式开启,
//   其余所有参照行为逐字不变。
export async function queryRefRows(field, { keyword = '', pageSize = 200, row = null, skipAuditFilter = false, devFilePanel = '', ownerPanel = '' } = {}) {
  const r = normRef(field)
  // 级联过滤(2026-10-09):filter 值支持 `$字段` 占位,按本行取值;
  //   解析不出值(没选上级字段/没传本行)⇒ 直接无候选,避免把全库仓位倒给用户选。
  const filter = {}
  for (const [k, v] of Object.entries(r.filter || {})) {
    const rv = resolveFilterValue(v, row)
    if (rv === null) return []
    filter[k] = rv
  }
  const hasAlternativeFilter = Object.values(filter).some(Array.isArray)
  let refConfig = null
  try {
    refConfig = await getRefPanelConfig(r.refPanel)
  } catch (e) {
    /* 配置不可得时按普通多单据面板查询 */
  }
  const singleDoc = refConfig?.metadata?.singleDoc === true
  // 单单据面板：condition 不带 filter——单据行顶层无明细字段，后端过滤不到明细；
  // filter/keyword 在展平后的明细行上应用
  const cond = singleDoc || hasAlternativeFilter ? {} : { ...filter }
  if (devFilePanel) cond._devFilePanel = devFilePanel
  // 2026-08-25：参照面板有「审核」流程（单据类面板）时，仅已审核来源单据可选（对齐 T+：已审核才能选择生单）
  // 2026-11-01：skipAuditFilter 时跳过（见函数头注释;纸面单据的该列不可靠,不能据此过滤）
  if (!skipAuditFilter && !cond['单据状态']) {
    try {
      const hasAudit = (refConfig?.metadata?.buttonGroups || []).some((g) =>
        (g.actions || []).some((a) => ['审核', '提交审批'].includes(a)))
      if (hasAudit) cond['单据状态'] = '已审核'
    } catch (e) {
      /* 配置不可得时不强制过滤 */
    }
  }
  // 单单据面板：keyword 也不传后端（单据行无明细字段，后端匹配不到），前端展平后过滤
  // 2026-09-28:按「参照面板 + 条件 + 关键词 + 页大小」记忆化 —— 同一参照面板的多个字段
  //   (如 供应商/供应商代码/供应商名称 同指 GFDA)此前各拉一次明细行,现共用一次结果;
  //   字段之间只是 refField/displayField 映射不同,行数据完全相同。30 秒 TTL。
  const effKeyword = singleDoc ? '' : keyword
  const rowsKey = `${r.refPanel}|${JSON.stringify(cond)}|${effKeyword}|${pageSize}`
  const loadRows = () => queryFormDataList({ panelCode: r.refPanel, reference: true, condition: cond, keyword: effKeyword, pageNo: 1, pageSize })
  // 分发/改派后重新打开必须立即生效，不能沿用 30 秒缓存。
  const res = devFilePanel ? await loadRows() : await memoRef(refRowsCache, rowsKey, REF_ROWS_TTL, loadRows)
  let list = res.list || []
  // 组装工艺的四个产品参照共用候选列。点产品编号等入口时也要显示三格合成的尺寸。
  if (r.refPanel === 'RD_PROD_INFO' && (ownerPanel === 'RD_ASM_PROC' || [r.refField, r.displayField].includes('产品整体尺寸'))) {
    list = list.map(withOverallSize)
  }
  if (singleDoc && list.some((row) => row?.detail)) {
    const tabKey = refConfig?.detail?.tabs?.[0]?.key || 'items'
    list = list.flatMap((doc) => (doc?.detail?.[tabKey] || []).map((row) => (
      r.refPanel === 'INV' ? { 所属类别: doc['类别'] || '', ...row } : row
    )))
    if (keyword) {
      const k = String(keyword).toLowerCase()
      list = list.filter((row) => Object.values(row).some((v) => String(v ?? '').toLowerCase().includes(k)))
    }
  }
  return filterRefRows(list, filter)
}

/** 参照面板数据行数(用于动态切换弹窗/下拉模式:≤20 弹窗,>20 下拉)
 *  2026-09-28:按 **refPanel** 记忆化(此前按字段发请求 ⇒ 68 个参照字段同指一面板会发 35 次);
 *  30 秒 TTL,过期即重算,保持"刷新面板后自动切换模式"的既有语义。
 *  2026-10-15:带 `countOnly` —— 这里只要 totalSize,不要行。此前走完整取数,对**档案模式**
 *  参照(商品档案 INV:3,874 行 × 75 列 = 4.1 MB,档案模式按契约忽略 pageSize 全量返回)
 *  等于每次打开面板都白拉 4 MB;库存报表三张的「存货」参照全指 INV,实测有并行负载时
 *  28~36 s,直接打穿前端 axios 15 s 线。带 countOnly 后服务端只跑 COUNT、list 返回空。 */
export async function refRowCount(field) {
  const r = normRef(field)
  if (!r.refPanel) return 0
  try {
    return await memoRef(refCntCache, r.refPanel, REF_CNT_TTL, async () => {
      const res = await queryFormDataList({ panelCode: r.refPanel, reference: true, condition: {}, pageNo: 1, pageSize: 1, countOnly: true })
      return res.totalSize || 0
    })
  } catch (e) {
    return 0
  }
}

/** 参照下拉远程搜索(>20 行时替代弹窗;返回 [{label, value, row}]) */
export async function refSelectOptions(field, keyword = '') {
  const r = normRef(field)
  const rows = await queryRefRows(field, { keyword, pageSize: 100 })
  const valueField = r.refField
  const displayField = r.displayField || r.refField
  return rows.map((row) => ({
    label: String(row[displayField] ?? ''),
    value: row[valueField] ?? '',
    row,
  }))
}

// SQL 后端返回原始值；这里返回 null 让调用方直接显示该值
export function refLabelOf(field, value) {
  if (value === undefined || value === null || value === '') return ''
  return null
}

// 参照字段选项由 SQL 后端 meta 提供，前端不再本地解析
export function resolveRefOptions(field) {
  return null
}

// 字段选项统一解析：普通下拉返回原 options
export function fieldOptions(field) {
  return field.options || []
}

// ==================== SQL 后端接口 ====================

/**
 * 面板配置。
 *
 * 2026-11-13 角色字段视图:默认带 `view=role`,由后端在 yj_field 之上叠"本角色显示/隐藏"。
 * 界面设置里把视图切成「系统整体」时,这里改发 `view=system` —— 只是不叠覆盖,数据一行不动。
 * 直接读 localStorage 而不是拿 pinia store:本模块被大量非组件代码调用,担不起"store 还没装好"。
 */
export async function getPanelConfig(panelCode) {
  const view = localStorage.getItem('mes_field_scope') === 'system' ? 'system' : 'role'
  const config = unwrap(await request.get('/px/getPanelConfig', { params: { panelCode, view } }))
  return normalizeApprovalConfig(withMixBomLabels(panelCode, config))
}

export async function getPermMatrix(panelCode) {
  return unwrap(await request.get('/px/getPermMatrix', { params: { panelCode } }))
}

export async function getNewFormPermMatrix({ panelCode, operationName }) {
  const payload = unwrap(await request.get('/px/getNewFormPermMatrix', { params: { panelCode, operationName } }))
  return normalizeApprovalPayload(withMixBomLabels(panelCode, payload))
}

export async function getFormDescriptor({ panelCode, code }) {
  // 严格解包:无该面板查看权限时后端返回 HTTP 200 + code 403,必须当错误抛出
  // 才能让表单页出提示,而不是渲染一张空表单(2026-09-22)
  const payload = unwrapStrict(await request.get('/px/getFormDescriptor', { params: { panelCode, code } }))
  return normalizeApprovalPayload(withMixBomLabels(panelCode, payload))
}

export async function queryFormDataList(params) {
  // 同上:列表页原先 `res.list || []` 把权限拒绝吃成空表,用户看不到原因
  return unwrapStrict(await request.post('/px/queryFormDataList', params))
}

// ==================== 产品开发下发(2026-09-09) ====================

/** 下游面板元数据(矩阵列头):[{panelCode, panelName}] */
export async function rdDevMeta() {
  return unwrap(await request.get('/px/rdDev/meta'))
}

/** 产品信息表侧边栏按钮状态:{ productCode, dispatched, canAssign, l2Approver, assigns } */
export async function rdDevButtonState(docNo) {
  return unwrap(await request.get('/px/rdDev/buttonState', { params: { docNo } }))
}

/** 四文件分工状态(分发责任人弹窗回显):{ productCode, dispatched, assigns, assignNames, canAssign } */
export async function rdDevAssignState(docNo) {
  return unwrap(await request.get('/px/rdDev/assignState', { params: { docNo } }))
}

/** 启用账号清单(一级通过选二级审核人 / 分发责任人选人):[{username, realName}] */
export async function rdDevUsers() {
  return unwrap(await request.get('/px/rdDev/users'))
}

/** 已下发产品的开发矩阵 */
export async function rdDevBoard() {
  return unwrap(await request.get('/px/rdDev/board'))
}

/** 参照标注:某面板下这批产品是 未开发 / 已开发 */
export async function rdDevAnnotate(panelCode, productCodes) {
  return unwrap(await request.post('/px/rdDev/annotate', { panelCode, productCodes }))
}

/** 规格书两级分发:某产品的分配总览(总负责人弹窗;supervisor/assigns/kinds) */
export async function specAssignState(code) {
  return unwrap(await request.get('/px/specAssign', { params: { code } }))
}

/** 规格书两级分发:单张规格书单的分配(编辑闸门;hasAssign=false 不受封锁) */
export async function specAssignDoc(no) {
  return unwrap(await request.get('/px/specAssign/doc', { params: { no } }))
}

/** 四个受控文件:我能不能编这张单 { applicable, canEdit, reason, productCode, owner, ownerName }(2026-09-21) */
export async function rdDevFileEdit(panelCode, docNo) {
  return unwrap(await request.get('/px/rdDev/fileEdit', { params: { panelCode, docNo } }))
}

/**
 * 「本单引用的规格书变了吗」判定(2026-10-16 用户口径)—— 只对引用方有意义:
 * 成型工艺清单 / 组装工艺清单 / 出货检验计划表(规格书是数据源,方向相反)。
 * { applicable, needCheck, specNo, specStatus, specChangedAt, docChangedAt, reason }
 * reason: spec_in_flux(规格书正在改/被弃审回草稿) | spec_newer(规格书改完且比本单新)。
 */
export async function rdSpecDrift(panelCode, docNo) {
  return unwrap(await request.get('/px/rdDev/specDrift', { params: { panelCode, docNo } }))
}

/**
 * 「本单引用的产品信息表变了吗」判定(2026-10-16 用户口径:「产品信息表要是申请修改,那些引用
 * 产品信息表的怎么办?应该也做一个提示通知」)—— 对四个引用方(规格书/成型工艺清单/组装工艺清单/
 * 出货检验计划表)按 [产品编号] 关联。
 * { applicable, needCheck, prodNo, prodStatus, productCode, prodChangedAt, docChangedAt, reason }
 * reason: prod_in_flux(正在修改申请中/修改中) | prod_reaudited(被弃审退回草稿) | prod_newer(改完更晚)。
 */
export async function rdProdInfoDrift(panelCode, docNo) {
  return unwrap(await request.get('/px/rdDev/prodInfoDrift', { params: { panelCode, docNo } }))
}

/**
 * 四个下游面板的「待开发单据」(侧栏按钮 + 红点数字的唯一真源):
 * { panelCode, pendingCount, rows:[{ 单据编号, 产品编号, 产品名称, 状态, 下游单据编号 }] }
 * ⚠ rows 已由后端按「当前登录人是该面板负责人」过滤 ⇒ rows.length>0 就等于"我被分发到了这个面板",
 *   按钮显隐直接用它,前端不再自己判权限;pendingCount = rows 里「未开发」的条数(红点数字)。
 */
export async function rdPendingDocs(panelCode) {
  return unwrap(await request.get('/px/rdDev/pendingDocs', { params: { panelCode } }))
}

// ==================== 立项申请:分发对接人 / 确认责任人(2026-10-08 研发流程图③④) ====================

/**
 * 立项申请流程状态(侧栏两按钮的唯一真源):
 * { status, level, liaison, liaisonName, owner, ownerName, canDispatchLiaison, canConfirmOwner }
 * ⚠ 走 /rdFlow/* 而不是 /rdDev/* —— 后者要 RD_PROD_INFO 的查看权,立项线的销售/对接人会被 403 挡掉。
 */
export async function rdFlowState(docNo) {
  return unwrap(await request.get('/px/rdFlow/state', { params: { docNo } }))
}

/** 启用账号清单(立项侧选人下拉):[{username, realName}] */
export async function rdFlowUsers() {
  return unwrap(await request.get('/px/rdFlow/users'))
}

/**
 * 按库存状况表口径回填明细现存量：有仓库取仓库库存，无仓库取全部仓库合计。
 * 选择存货后即时调用，避免引用存货档案中的静态值。
 *
 * ⚠ 2026-10-18 修「商品面板里显示没有库存」:原实现写死 `pageNo:1, pageSize:500`,
 *   只取库存状况表**第一页**。正式库 `v_stock_balance` 实测 **1366 行** ⇒ 501 行之后的
 *   存货永远匹配不到、现存量回填成 0,用户看到的就是「没有库存」。
 *   现在走 `fetchAllRows` 翻页拉全(规则与边界用例见 pagedQuery.js / engine.test.js)。
 */
export async function fillCurrentStock(rows) {
  // YINJIA-MES:HSDZ 字段键(物料代码/物料名称)与 light-mes 键一并识别
  const targets = (Array.isArray(rows) ? rows : [rows]).filter((row) => (
    row && Object.prototype.hasOwnProperty.call(row, '现存量')
      && (row['存货编码'] || row['产品编码'] || row['材料编码'] || row['物料代码']
        || row['存货名称'] || row['产品名称'] || row['材料名称'] || row['物料名称'])
  ))
  if (!targets.length) return 0
  const stockRows = await fetchAllRows((pageNo, pageSize) =>
    queryFormDataList({ panelCode: 'STOCK_STATUS', condition: {}, pageNo, pageSize }))
  for (const row of targets) {
    const code = String(row['存货编码'] || row['产品编码'] || row['材料编码'] || row['物料代码'] || '').trim()
    const name = String(row['存货名称'] || row['产品名称'] || row['材料名称'] || row['物料名称'] || row['存货'] || '').trim()
    const warehouse = String(row['仓库'] || row['预出仓库'] || row['出库仓库'] || '').trim()
    const quantity = stockRows.reduce((sum, stock) => {
      const stockCode = String(stock['存货编码'] || '').trim()
      const stockName = String(stock['存货'] || '').trim()
      const stockWarehouse = String(stock['仓库'] || '').trim()
      const itemMatches = code ? code === stockCode : name === stockName
      if (!itemMatches || (warehouse && warehouse !== stockWarehouse)) return sum
      const value = Number(stock['现存量(主)'])
      return sum + (Number.isFinite(value) ? value : 0)
    }, 0)
    row['现存量'] = Math.round(quantity * 100) / 100
    if (Object.prototype.hasOwnProperty.call(row, '现存量说明')) {
      row['现存量说明'] = warehouse ? `库存状况表（${warehouse}）` : '库存状况表（全部仓库）'
    }
  }
  return targets.length
}

/**
 * 调用面板按钮。
 *
 * @param timeoutMs 可选:**单次请求的超时**(默认走 request.js 的 15 s)。重活儿(库存月结要按流水重算
 *   上千个库存键、正式库实测 2~3 s 且随数据增长)留足余量,免得服务端还在跑、前端先报超时
 *   —— 2026-10-15 用户报「取消后再月结超时报错」就是这个 15 s 线卡出来的(服务端其实跑完了)。
 */
export async function callButton({ panelCode, buttonName, formData, buttonParam, timeoutMs, mobilePage, editHeaders }) {
  // 按钮名对齐 SQL 后端（中止执行/整单中止→中止、草稿→取消中止、保存类→提交）
  // ⚠ 「保存为草稿」**不在**此列(2026-09-20 修):它必须原样透传给后端,后端 case "保存为草稿"
  //   走 save(markSaved=false) —— 只落库、不归档/不送审、不做必填校验。
  //   此前它和「保存」一起被改写成「提交」⇒ 点「保存为草稿」实际发的是提交请求:
  //   草稿被直接归档/送审,而且缺必填还会被后端挡下(实测:界面点草稿→后端收到 buttonName="提交"→400)。
  const apiName = buttonName === '中止执行' || buttonName === '整单中止' ? '中止'
    : buttonName === '草稿' ? '取消中止'
      : buttonName === '保存' || buttonName === '保存新增' ? '提交'
        : buttonName
  const cfg = timeoutMs ? { timeout: timeoutMs } : {}
  if (mobilePage) cfg.headers = { 'X-Mobile-Page': mobilePage }
  if (editHeaders) cfg.headers = { ...cfg.headers, ...editHeaders }
  // 手机提交和审批被拒时可能是 HTTP 200 + 业务 403，不能向操作者报告成功。
  const response = await request.post('/px/callButton', { panelCode, buttonName: apiName, formData, buttonParam }, cfg)
  if (affectsPortal(apiName, response)) notifyPortalRefresh()
  // 撤回删除申请不走审批版本校验，但同样必须拦截 HTTP 200 中的业务错误。
  return mobilePage || apiName === '提交审批' || apiName === '撤回删除申请' || isApprovalDecision(apiName) ? unwrapStrict(response) : unwrap(response)
}

/**
 * 更新样品单「进度描述」(2026-11-11 用户口径)。
 *
 * <p>用户原话：「像图片的一样加一个进度描述的字段列，由提交人实时去更新状态，
 * 这个字段<b>不受归档约束</b>，但是也是<b>只能谁提交的谁来修改</b>」。</p>
 *
 * <p>为什么不走 callButton/保存:常规保存的闸门是 draftEditable（草稿/修改中），
 * 而本字段归档后仍要能改 ⇒ 服务端单开 /px/sampleProgress 窄接口，
 * 只校验「是不是这张单的申请人」，只改这一列，不触发审批流。</p>
 *
 * @param panelCode RD_SAMPLE_EXT / RD_SAMPLE_ND（外部单，头级）
 * @param docNo     单据编号
 * @param text      进度描述正文
 */
export async function updateSampleProgress({ panelCode, docNo, text }) {
  return unwrap(await request.post('/px/sampleProgress', { panelCode, docNo, text }))
}

export async function deleteForms({ panelCode, rowCodes }) {
  return unwrap(await request.post('/px/deleteForms', { panelCode, rowCodes }))
}

/**
 * 下拉字段「选项库」自动增项(2026-11-11 用户口径:处理意见「选择库可自动增加处理意见」)。
 * 纸面 el-select(allow-create)里手输的新值通过它落进 yj_field.dict_sql,以后所有人下拉都能选到。
 * 后端只做加法、只认 VALUES 字面量形态;返回 false = 不需要/不允许追加(前端静默)。
 */
export async function appendFieldOption({ panelCode, label, option }) {
  return unwrap(await request.post('/px/appendFieldOption', { panelCode, label, option }))
}

/**
 * 下拉字段「选项库」**整体维护**(2026-11-11 用户口径:处理意见「能不能增加按钮或者弹窗?弹窗形式更好维护」)。
 * 提交整份选项清单(可增/删/改名/排序),写回 `yj_field.dict_sql`;需要该面板的「自定义字段」权。
 */
export async function saveFieldOptions({ panelCode, label, options }) {
  return unwrap(await request.post('/px/saveFieldOptions', { panelCode, label, options }))
}

/** 表格列自定义:保存排序/栏名/显隐 */
export async function saveColumnPrefs({ panelCode, columns }) {
  return unwrap(await request.post('/px/saveColumnPrefs', { panelCode, columns }))
}

/** 表头调整:保存表头字段的排序/栏名/显隐(hidden+visible 同开同关) */
export async function saveHeaderPrefs({ panelCode, columns }) {
  return unwrap(await request.post('/px/saveHeaderPrefs', { panelCode, columns }))
}

// ==================== 角色字段视图(2026-11-13,两层:系统整体 → 角色) ====================
// 口径:原「表格调整 / 表头调整」照旧写 yj_field(系统整体);这一组只写"本角色显示/隐藏",
// 同一角色所有账号看到的一样,不细分个人;顺序与栏名仍由整体决定。
// 三态:行存在=本角色显式设定,行不存在=跟随系统整体(与整体相同会被自动删行)。

/** 对话框数据源:本角色在该面板表头/明细逐行的 shown/baseShown/overridden/required */
export async function getFieldView(panelCode) {
  return unwrap(await request.get('/px/fieldView', { params: { panelCode } }))
}

/** 保存本角色视图(显隐 + 角色内序号):place = header | detail;columns = [{label, visible, seq}] */
export async function saveRoleFieldView({ panelCode, place, columns }) {
  return unwrap(await request.post('/px/saveRoleFieldView', { panelCode, place, columns }))
}

/** 恢复继承:清掉本角色在该面板的覆盖(panelCode 传空 = 全部面板) */
export async function resetRoleFieldView({ panelCode } = {}) {
  return unwrap(await request.post('/px/resetRoleFieldView', { panelCode: panelCode || '' }))
}

/** 角色模板 · 从系统整体一键复制到本角色(把整体的显隐与顺序落成显式视图) */
export async function copyRoleFieldViewFromSystem({ panelCode, roleCode }) {
  return unwrap(await request.post('/px/copyRoleFieldViewFromSystem', { panelCode, roleCode: roleCode || '' }))
}

/** 角色模板 · 把本角色的视图套用到另一个角色(仅管理员) */
export async function copyRoleFieldViewToRole({ panelCode, roleCode }) {
  return unwrap(await request.post('/px/copyRoleFieldViewToRole', { panelCode, roleCode: roleCode || '' }))
}

/** 可套用的角色清单 */
export async function fieldViewRoles(panelCode) {
  return unwrap(await request.get('/px/fieldViewRoles', { params: { panelCode } }))
}

// ==================== 动态字段(备用列池;规格 docs/design/动态字段扩展-备用列池-V1.0.md) ====================

/** 字段管理总览:现有动态字段 + 备用列池占用/脏行 */
export async function extFieldOverview(panelCode) {
  return unwrap(await request.get('/px/extFields', { params: { panel: panelCode } }))
}

/** 绑定新字段到空闲备用列(仅管理员;守卫在后端) */
export async function extFieldAdd(payload) {
  return unwrap(await request.post('/px/extField/add', payload))
}

/** 退绑(数据保留,永不 DROP;仅管理员) */
export async function extFieldRetire(payload) {
  return unwrap(await request.post('/px/extField/retire', payload))
}

// ==================== 选单流转(对齐 T+ SelectVoucher;占用跟踪 form_flow_link) ====================

/** 选单来源查询:已审核 + 未被占用行(带 _lineKey/剩余数量)
 *  keyword(可选)= 关键字模糊搜索(单号/供应商/物料名都能命中,与列表页搜索同一口径)
 *  includeDone(可选)= 是否把「全部完成」的单据也返回(2026-12-04 用户口径「选单默认看不到已完成,
 *  除非勾选不过滤」);不传 = 后端缺省 true(其它选单入口行为不变),合单生单显式传勾选值。 */
export async function outsourceFlowSources({ sourcePanel, targetPanel, sourceKey, businessType = '', condition = {}, pageNo = 1, pageSize = 20, keyword = '', includeDone }) {
  return unwrap(await request.post('/px/voucherFlow/sources', { sourcePanel, targetPanel, sourceKey, businessType, condition, pageNo, pageSize, keyword, includeDone }))
}

/** 采购流选单来源(与选单来源同服务,统一占用语义) */
export async function purchaseFlowSources(payload) {
  return outsourceFlowSources(payload)
}

/** 选单生单后写占用(来源行不再出现在选单列表;删除下游草稿自动释放) */
export async function linkOutsourceSelection(payload) {
  return unwrap(await request.post('/px/voucherFlow/link', payload))
}

/** 分批送料:行状态(订单量/已送/已退回/剩余/可送上限 + 下一批次号 + 已有批次清单) */
export async function batchFlowLines(payload) {
  return unwrap(await request.post('/px/batchFlow/lines', payload))
}

/** 分批送料:按行本次数量生成一张下游草稿(自动取批次号 + 按量占用 + 批次台账) */
export async function batchFlowGenerate(payload) {
  return unwrap(await request.post('/px/batchFlow/generate', payload))
}

/** 分批送料:按批次号反查(台账 + 上下游 link) */
export async function batchFlowBatch(batchNo) {
  return unwrap(await request.get('/px/batchFlow/batch', { params: { batchNo } }))
}

/* ── 采购订单材料码打印(供应商自行打码,2026-10-04):批次号在**打印时**登记并预约该行数量 ── */

/** 打印弹窗取数:订单行(含可打印量)+ 预填批次号(与生单同公式)+ 本订单已有打印记录 */
export async function puLabelDialog(orderNo) {
  return unwrap(await request.get('/px/puLabel/dialog', { params: { orderNo } }))
}

/** 登记打印:**一次可勾多行,服务端每行各出一张打印单**(单号列表见 单据编号列表) */
export async function puLabelPrint(payload) {
  return unwrap(await request.post('/px/puLabel/print', payload))
}

/**
 * 重打:同一张打印单原样再打一遍(只累加 打印次数,不新增预约 —— 一次一行后由它承担"重打不重复占量")
 *
 * ⚠ 2026-10-29 用 unwrapStrict:原来用 unwrap,后端回 403(供应商会话未放行)时**不抛错**,
 * 只返回 undefined ⇒ 界面弹「已重打(第 undefined 次) undefined」,用户以为打成功了。
 * 严格版在 code≠200 时抛出,走 catch 显示真实原因。
 */
export async function puLabelReprint(docNo, copies = 1) {
  return unwrapStrict(await request.post('/px/puLabel/reprint', { docNo, copies }))
}

/** 该单据的批次号是否因"来自材料码打印明细"而**不可修改**(含草稿态;前端据此把单头批次号渲染成只读) */
export async function puLabelBatchLock(panelCode, docNo) {
  return unwrap(await request.get('/px/puLabel/batchLock', { params: { panelCode, docNo } }))
}

/**
 * 作废打印记录(软删):预约量立即释放回余量
 *
 * ⚠ 2026-10-29 用 unwrapStrict:原来用 unwrap,403 不抛错 ⇒ 界面显示「已作废」但记录纹丝不动
 * (用户报障「作废显示成功,时间没有变化」)。严格版让失败走到 catch。
 */
export async function puLabelVoid(docNo) {
  return unwrapStrict(await request.post('/px/puLabel/void', { docNo }))
}

/* ── 采购订单「报表打印记录」(2026-11-07):有金额/无金额两个报表的打印快照 + 重打/作废 ──
 * 与材料码的区别:报表打印**不占用订单量**,作废只软删记录;打印口径是「先落库再出纸」,
 * 纸上内容 = 服务端返回的落纸行(改过数量的行小计=单价×数量,没改的沿用订单原金额)。 */

/** 某张采购订单的打印记录(弹窗底部「已打印记录」) */
export async function puPrintRecords(orderNo) {
  return unwrap(await request.get('/px/puPrint/records', { params: { orderNo } }))
}

/** 打印额度(2026-11-09):剩余可打 = 订单数量×(1+超送比例)−已送+已退回−已打印;按打印版式隔离(有金额/无金额各打各的) */
export async function puPrintQuotas(orderNo, format) {
  return unwrap(await request.get('/px/puPrint/quotas', { params: { orderNo, format } }))
}

/** 对着另一版式打印(2026-11-09):按现有记录的行/数量用另一版式再出一张,两张互写「对应单号」 */
export async function puPrintTwin(docNo, delivery = {}) {
  return unwrapStrict(await request.post('/px/puPrint/twin', { ...delivery, docNo }))
}

/** 登记一次打印:返回落纸行(服务端重算数量/小计,前端拿它出纸,保证「记录=纸」同源) */
export async function puPrintSave(payload) {
  // 写接口一律严格解析:403/校验失败必须抛错,不能像 v3.65 那样"提示成功但什么都没变"
  return unwrapStrict(await request.post('/px/puPrint/print', payload))
}

/** 重打/补打:同一张打印记录原样再打 copies 份(默认 1;只累加打印次数,不新增记录) */
export async function puPrintReprint(docNo, copies = 1) {
  return unwrapStrict(await request.post('/px/puPrint/reprint', { docNo, copies }))
}

/** 作废打印记录(软删):报表打印不占用订单量,没有预约要释放 */
export async function puPrintVoid(docNo) {
  return unwrapStrict(await request.post('/px/puPrint/void', { docNo }))
}

/** 打印记录明细(2026-11-09 用户口径「这一行我想要点击可以看到明细」):只读快照行,不改打印次数 */
export async function puPrintDetail(printNo) {
  return unwrapStrict(await request.get('/px/puPrint/lines', { params: { docNo: printNo } }))
}

/**
 * 需方联系人候选(2026-11-11 用户口径「需方的联系人和联系方式改为打印前先弹窗,
 * 下拉选择名字和联系方式。可以新增」)—— 存系统参数 `pu_order.buyer_contacts`,返 [{姓名, 联系方式}]。
 */
export async function puPrintBuyerContacts() {
  return unwrapStrict(await request.get('/px/puPrint/buyerContacts'))
}

/** 新增一条需方联系人候选(姓名 + 联系方式;同一条重复提交不会重复存,返回整份名单) */
export async function puPrintBuyerContactAdd(payload) {
  return unwrapStrict(await request.post('/px/puPrint/buyerContacts', payload || {}))
}

/**
 * 整份保存需方联系人名单(2026-11-11 用户口径「没有删除按钮吗,输错了怎么办」):
 * 管理弹窗里改名 / 删掉 / 新增后一次提交,服务端清洗(去空/去重/上限 12 条)后覆盖系统参数,返回整份名单。
 */
export async function puPrintBuyerContactSave(contacts) {
  return unwrapStrict(await request.put('/px/puPrint/buyerContacts', { contacts: contacts || [] }))
}

/**
 * 合单送货单(2026-12-07 用户口径「无金额打印(送货单)也需要有和合单生单一样的功能」):
 * 一次提交多张**同一供应商**采购订单的行/数量/赠品数量,服务端逐单落「无金额」快照,
 * 返合并后的落纸行(每行带 来源订单号),前端只出一张纸。
 */
export async function puPrintMerge(payload) {
  return unwrapStrict(await request.post('/px/puPrint/merge', payload || {}))
}

/* ── 供应商采购打印·日期范围偏好(2026-12-07):全局默认 + 每家供应商覆盖并记忆 ─────────
 * 供应商会话:GET 取自己的覆盖(没有覆盖回落到全局默认);POST 存自己的覆盖。
 * 供应商权限配置页:GET/POST /defaults 读写全局默认(后端 requireAccountConfig)。 */

/** 当前会话生效的打印日期范围 { dateFrom, dateTo, source, canSave, supplierCode } */
export async function supplierPortalPref() {
  return unwrap(await request.get('/supplier/portal/pref'))
}

/** 供应商保存自己的日期范围覆盖(存到自己账号;内部账号后端会拒) */
export async function supplierPortalSavePref(dateFrom, dateTo) {
  return unwrapStrict(await request.post('/supplier/portal/pref', { dateFrom: dateFrom || '', dateTo: dateTo || '' }))
}

/** 全局默认日期范围(供应商权限配置页) */
export async function supplierPortalDefaults() {
  return unwrap(await request.get('/supplier/portal/defaults'))
}

/** 保存全局默认日期范围(供应商权限配置页) */
export async function supplierPortalSaveDefaults(dateFrom, dateTo) {
  return unwrapStrict(await request.post('/supplier/portal/defaults', { dateFrom: dateFrom || '', dateTo: dateTo || '' }))
}

/** 保存「收料超送比例」(生单对话框改动即自动保存):落系统参数 receive_over_ratio,传 0~1 小数 */
export async function batchFlowSaveOverRatio(overRatio) {
  return unwrap(await request.post('/px/batchFlow/overRatio', { overRatio }))
}

/* ── 采购入库单「一行拆多个仓库」(2026-11-17 客户口径) ──
 * 用户原话:「采购入库单在草稿状态下要可以实现一个明细划分多个仓库来存放」+
 * 「来源采购订单行号和上游的行号不变」;数量口径「各仓库合计 = 该行实收数量」。
 * 服务端在一个事务里做三件事:复制物理行(原样带上 源单行号/批次号)、按数量占比分摊金额、
 * 把占用链 form_flow_link 一起拆 —— 前端只提交分配清单,口径以服务端为准。 */
export async function splitPurInLine({ docNo, lineId, allocs }) {
  return unwrapStrict(await request.post('/px/purIn/split', { docNo, lineId, allocs: allocs || [] }))
}

/**
 * 采购入库单「多仓库入库」弹窗一次性提交多行(2026-11-17 用户口径:工具栏按钮 → 和生单一样的界面,
 * 每行下拉展开成多个仓库子行)。服务端用一个事务包住全部行:任一行不合法整批回滚。
 * @param {{docNo:string, lines:Array<{lineId:number, allocs:Array<{仓库:string,仓位编码?:string,数量:number}>}>}} p
 */
export async function splitPurInMultiWh({ docNo, lines }) {
  return unwrapStrict(await request.post('/px/purIn/multiWh', { docNo, lines: lines || [] }))
}

/**
 * 采购入库单每行的拆分组锚点 [{id, 源行id}](2026-11-17):
 * 弹窗靠它把"从同一行分出来的几行"缩进到一起、并支持合并回一行。
 * 源行id 是内部标记、不是面板字段,通用取数不会带出来,故单独查。
 */
export async function purInWhGroups(docNo) {
  return unwrap(await request.get('/px/purIn/groups', { params: { docNo } }))
}

// ==================== 统一生单对话框(2026-10-31 用户口径) ====================
/**
 * 生单预览:勾选的来源单据(一张 = 原「生单」,多张 = 「批量生单」)各自的明细行。
 * 返回 { targetPanel, targetName, batchFlow, overRatio, docs:[{sourceNo,status,header,lines,nextBatchNo,batches}] };
 * 分批链路(采购订单→送料暂收单)与普通推式生单返回**同一份行契约**(数量/已送数量/剩余数量/可送上限/rowKind)。
 *
 * ⚠ 用 unwrapStrict(与 puLabelReprint 同款):权限拒绝是 **HTTP 200 + body code 403**,
 *   走 unwrap 时后端那句"当前角色无该面板「可见」权限"不会抛错 ⇒ 对话框只是空的,
 *   用户看到的像"这张单没有明细"(2026-10-29 那类误判)。
 */
export async function pushFlowLines({ panelCode, action, sourceNos }) {
  return unwrapStrict(await request.post('/px/push/lines', { panelCode, action, sourceNos }))
}

/** 生单:按「勾选的行 + 本次数量」逐张生成(单张/多张同一入口),返回 { 生成:[], 失败:[] } */
export async function pushFlowGenerate({ panelCode, action, docs, overRatio }) {
  return unwrapStrict(await request.post('/px/push/generate', { panelCode, action, docs, overRatio }))
}

/**
 * **合单生单**(2026-11-13 用户口径):多张**同一供应商**的采购订单 → **一张**送料暂收单。
 *
 * 与 {@link pushFlowGenerate} 的入参完全一致(docs 结构相同、仓库/仓位按行带),区别只在后端:
 * generate 逐张各出一张目标单,merge 把所有行并进同一张。故前端两个对话框可以共用同一份行契约。
 */
export async function pushFlowMerge({ panelCode, action, docs, batchNo, overRatio }) {
  return unwrapStrict(await request.post('/px/push/merge', { panelCode, action, docs, batchNo, overRatio }))
}



/**
 * Upload a voucher image to the MES backend. The backend owns the cloud OCR
 * credentials and returns schema-whitelisted form data for user confirmation.
 */
export async function recognizeFormImage({ panelCode, image }) {
  const body = new FormData()
  body.append('panelCode', panelCode)
  body.append('image', image, image.name || 'voucher.jpg')
  const response = await request.post('/ocr/scan-form', body, { timeout: 60000 })
  if (response?.code && response.code !== 200) {
    throw new Error(response.message || 'OCR 识别失败')
  }
  return unwrap(response)
}

// ==================== 专属视图数据（生产看板 / 返修工作台） ====================
// SQL 数据接口尚未实现，页面显示未接入提示
export function getProdBoard() {
  return null
}

export function getReworkTasks() {
  return []
}

export function reworkAction(row, action) {
  return false
}

// 工具栏快捷键提示（对齐真实 T+ 按钮）
export const SHORTCUTS = {
  保存: 'Alt+S',
  保存新增: 'Alt+\\',
  保存打印: 'Alt+G',
  直接打印: 'Alt+P',
  打印: 'Alt+;',
  预览: 'Alt+/',
  打印模板设置: 'Alt+,',
  导出: 'Alt+X',
  放弃: 'Alt+Z',
}
