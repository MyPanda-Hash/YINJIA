/**
 * 「来料品质流程监控」(原名「品质流程监控」,2026-11-20 用户口径改名;面板码不变)的**纯逻辑**:
 * 把后端一行数据摊成「送料 →(检验单 ∥ 检验数据记录)→ 入库」主链 + 「不合格 → 不合格品处理 / 退回」分支,
 * 并给出每个节点的时态与跳转目标。
 *
 * 为什么单独成模块而不是写在 QcFlowMonitor.vue 里:
 *   · 六张单的时态判定(已审核/草稿/审批中/作废/未生成/免检)是这一页最容易改错的地方,
 *     抽出来才能单测(见 qcFlow.test.js);
 *   · 跳转**必须**先过面板查看权 —— 判定放在这里,前端各处(主链节点、分支节点、列表链接)只有一个实现,
 *     不会出现"看板点了会拦、列表点了不拦"的漂移。
 *
 * 口径与后端 QcFlowService 一一对应:
 *   状态 5 档 = yj_doc_status 折叠(已作废 > 已中止 > 审批中 > 已审核 > 草稿);
 *   「免检」= 该物料 bs_inv.来料检验 <> '是' 且还没有检验单(免检批次不走来料检验);
 *   分支链只在「有不合格品处理单/退回单,或检验被判不合格」时才显示(全合格批次不占版面)。
 *
 * 检验数据记录(2026-11-20 用户口径「和来料检验单作为并列关系的指向采购入库单」):
 *   主链上是**与来料检验单并列**的一个节点(qcFlow.rec),两单都审完「当前环节」才离开「检验」;
 *   `main` 仍是 [送料, 检验, 入库] 三格,记录单另给 `rec` —— 渲染层把 检验 与 记录 叠成同一列,
 *   这样列表/看板/单测都不用为"中间多一格"重排所有下标。
 */
import { canViewPanel } from '../auth/panelAccess.js'

/**
 * 六张单对应的目标面板(面板码是跳转的唯一凭据)。
 * recv/insp/rec/in 是主链(insp 与 rec 并列);tc(不合格品处理单(来料))/ret(暂收退回单)是不合格分支。
 */
export const FLOW_PANELS = Object.freeze({
  recv: Object.freeze({ code: 'QC_RECV', name: '送料暂收单' }),
  insp: Object.freeze({ code: 'QC_INSP', name: '来料检验单' }),
  rec: Object.freeze({ code: 'QC_INSP_REC', name: '检验数据记录' }),
  in: Object.freeze({ code: 'PURCHASE_IN', name: '采购入库单' }),
  ret: Object.freeze({ code: 'QC_RETURN', name: '暂收退回单' }),
  tc: Object.freeze({ code: 'QC_TC_IN', name: '不合格品处理单(来料)' }),
  selfRec: Object.freeze({ code: 'QC_SELF_INSP_REC', name: '检验数据记录（自制）' }),
  selfTc: Object.freeze({ code: 'QC_BHZ', name: '不合格品处理单(自制物料)' }),
})

/** 面板由服务端的供方分流标记确定。看板、列表和提示共用此映射。 */
export function flowPanel(row, key) {
  if (Number(row?.['自制采购']) === 1) {
    if (key === 'rec') return FLOW_PANELS.selfRec
    if (key === 'tc') return FLOW_PANELS.selfTc
  }
  return FLOW_PANELS[key]
}

/** 单据状态 → 展示档位(tone 同时给看板节点底色与列表 el-tag 用) */
export const STATUS_TONE = Object.freeze({
  已审核: 'done',
  草稿: 'draft',
  审批中: 'warn',
  已作废: 'void',
  已中止: 'void',
  未生成: 'none',
  免检: 'skip',
})

/** tag 类型映射(el-tag 的 type 词与 tone 不同名:done↔success) */
export function tagTypeOf(tone) {
  if (tone === 'done') return 'success'
  if (tone === 'warn') return 'warning'
  if (tone === 'void') return 'danger'
  if (tone === 'draft') return 'primary'
  return 'info'
}

/**
 * 节点时态:
 * @param {string} docNo 单据编号(空 = 该环节还没有单据)
 * @param {string} status 单据状态(5 档之一)
 * @param {{skip?:boolean}} [opt] skip = 免检物料且没有检验单 ⇒ 这一节显示「免检」而不是「未生成」
 * @returns {'done'|'doing'|'warn'|'void'|'todo'|'skip'}
 */
export function stepState(docNo, status, opt = {}) {
  const no = String(docNo ?? '').trim()
  const st = String(status ?? '').trim()
  if (!no) return opt.skip ? 'skip' : 'todo'
  if (st === '已作废' || st === '已中止') return 'void'
  if (st === '已审核') return 'done'
  if (st === '审批中') return 'warn'
  return 'doing'
}

/** 采购订单号展示:有行号时追加 #N(与生产工序进度看板同一写法) */
export function poText(row) {
  const no = String(row?.['采购订单号'] ?? '').trim()
  if (!no) return ''
  const line = String(row?.['采购订单行号'] ?? '').trim()
  return line ? `${no} #${line}` : no
}

/**
 * 造一个节点。
 * @param {string} key FLOW_PANELS 的键
 * @param {any} no 单据编号
 * @param {any} status 单据状态
 * @param {any} date 单据日期
 * @param {{skip?:boolean, qty?:any, row?:object}} [opt]
 */
export function makeNode(key, no, status, date, opt = {}) {
  const docNo = String(no ?? '').trim()
  const st = String(status ?? '').trim() || '未生成'
  const skip = !!opt.skip && !docNo
  const target = flowPanel(opt.row, key)
  return {
    key,
    name: target.name,
    panel: target.code,
    no: docNo,
    status: docNo ? st : (skip ? '免检' : '未生成'),
    date: String(date ?? '').trim(),
    state: stepState(docNo, st, { skip: !!opt.skip }),
    tone: skip ? STATUS_TONE['免检'] : (STATUS_TONE[st] || STATUS_TONE['未生成']),
    skip,
    qty: opt.qty == null ? '' : String(opt.qty),
  }
}

/**
 * 一行 → 主链(送料→检验→入库,其中「检验」由 检验单 + 检验数据记录 两格并列构成)
 * + 不合格分支(不合格品处理 → 让步接收入库 / 退回供应商)。
 *
 * @param {object} row 后端 /px/qcFlow/list 的一行
 * @returns {{main: Array, rec: object, tc: object, ret: object, ng: Array,
 *            showNg: boolean, showTc: boolean, showRet: boolean, needInsp: boolean}}
 */
export function buildChain(row) {
  const needInsp = Number(row?.['自制采购']) === 1 || Number(row?.['需检验'] ?? 0) === 1
  const verdict = String(row?.['检验结论'] ?? '').trim()
  const insp = makeNode('insp', row?.['检验单号'], row?.['检验状态'], row?.['检验日期'], { skip: !needInsp })
  // 检验数据记录:与检验单并列(两单都审完当前环节才离开「检验」)。
  // 免检批次整个检验环节都不存在 ⇒ 它的「免检」由检验单那格说一次就够,记录格不重复挂标:
  //   · 需检验 ⇒ 没有记录时照常显示「未生成」(缺哪张补哪张);
  //   · 免检却没有记录 ⇒ 同样给「免检」(有单号时仍按真实状态显示,绝不把已有单据藏掉)。
  const rec = makeNode('rec', row?.['检验数据记录单号'], row?.['检验数据记录状态'], row?.['检验数据记录日期'], {
    row,
    skip: !needInsp,
  })
  const main = [
    makeNode('recv', row?.['送料暂收单号'], row?.['送料状态'], row?.['送料日期']),
    insp,
    makeNode('in', row?.['入库单号'], row?.['入库状态'], row?.['入库日期']),
  ]
  // 不合格分支(2026-12-02 客户口径):
  //   · 不合格品处理单(来料)是**纯内部流程单据**(不参与系统分流)⇒ 只作为节点显示、状态可见;
  //   · 真正的分流按**数量**:合格数量 → 采购入库(inspAutoPurchaseIn),不合格数量 → 暂收退回单(inspAutoReturn)。
  //     客户要做让步接收,就把数量填进「合格数量」,不存在"特采"这个概念(字段 2026-12-02 已下线)。
  //
  // ⚠ 版式(2026-12-01 用户口径「不合格处理单应该也在上面那两个并排那里,有不合格才有」):
  //   处理单升到中间那一格,与「来料检验单 ∥ 检验数据记录」并排;下方泳道只剩「暂收退回单」。
  const tc = makeNode('tc', row?.['不合格品处理单号'], row?.['不合格品处理状态'], row?.['不合格品处理日期'], { row })
  const ret = makeNode('ret', row?.['退货单号'], row?.['退货状态'], row?.['退货日期'])
  // 分支链什么时候出现:有不合格品处理单/退回单,或检验判了不合格(含部分不合格)。
  // 全合格 / 免检 / 还没检的批次不显示,免得每行都挂着两条"未生成"。
  const hasNgDoc = !!(tc.no || ret.no)
  const showNg = hasNgDoc || verdict === '不合格' || verdict === '部分不合格'
  // 有不合格数量、或已经有退回单 ⇒ 下方退回格要占版面(没有单据时显示「未生成」待办)
  const showRet = !!ret.no || showNg
  return {
    main,
    rec,
    tc,
    ret,
    ng: showRet ? [ret] : [],
    showNg,
    showTc: showNg,
    showRet,
    needInsp,
  }
}

/**
 * 跳转目标:能不能跳 + 跳到哪。
 *
 * 用户口径(2026-11-12):「可以知道每个单据的状态,和跳转,**如果没有对应面版的权限就无法跳转过去**。」
 * ⇒ 判定用 canViewPanel(与导航/我的桌面/单据间跳转同一真源),`user` 传 { isAdmin, visiblePanels }。
 * 没权限时 `ok=false`、`path=null` —— 调用方只提示「无查看该面板的权限」,**不要**发路由。
 *
 * @param {{isAdmin?:boolean, visiblePanels?:string[]}|null|undefined} user
 * @param {'QC_RECV'|'QC_INSP'|'PURCHASE_IN'|'QC_RETURN'|'QC_TC_IN'|string} panel
 * @param {string} docNo
 * @returns {{ok:boolean, path:string|null, query:object, reason:string}}
 */
export function jumpTarget(user, panel, docNo) {
  const code = String(panel ?? '').trim()
  const no = String(docNo ?? '').trim()
  if (!code || !no) return { ok: false, path: null, query: {}, reason: 'empty' }
  if (!canViewPanel(user, code)) return { ok: false, path: null, query: {}, reason: 'no-permission' }
  return { ok: true, path: `/panelx/list/${code}`, query: { docNo: no }, reason: '' }
}
