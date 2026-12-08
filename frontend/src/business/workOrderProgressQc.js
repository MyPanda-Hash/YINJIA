/**
 * workOrderProgressQc.js —— 生产工序进度看板「检验提示」的**纯逻辑**(2026-12-07)。
 *
 * 用户口径:「提示能不能更加明细，并把这个首件检验和出货检验（功能）分开处理」。
 * 改造前:一道工序只有一句「待品质检验: 成型」,首件检验与出货检验(功能)挤成同一个"成型",
 * 徽标也只有一个聚合状态,看不出来是两张单、各自到哪一步。
 *
 * 本模块只做**取数与文案口径**,不碰 DOM、不碰路由 —— 便于单测钉死,界面按它渲染:
 *   · {@link pendingInspDocLines} —— 行级提示条:每张**草稿/审批中**的检验单一行(点哪行开哪张);
 *   · {@link stepTypeBadges}      —— 工序环下徽标:按**检验类型**一枚(首件 / 功能 / 表观)。
 *
 * ⚠ 两条数据键命名口径:
 *   ① 检验类型是**数据键**(中文,不随语言变):面板 QC_PROC_INSP 在旧数据里仍叫「制程检验」,
 *      2026-11-11 起界面正名「出货检验（功能）」⇒ 这里用 {@link inspTypeLabel} 统一显示名;
 *   ② 显示的每个中文串仍要走 tt(),本模块只产出中文原文。
 */

/** 检验类型旧名 → 现名(只影响显示;数据键永远不改) */
const TYPE_ALIAS = Object.freeze({
  制程检验: '出货检验（功能）',
  组装成品检验: '出货检验表观',
})

/** 徽标短名(环下位置窄,11px 徽标放不下全称)
 *  ⚠ 键里的全角括号不是标识符字符,必须加引号(否则 JS 直接语法错) */
const TYPE_SHORT = Object.freeze({
  首件检验: '首件',
  '出货检验（功能）': '功能',
  出货检验表观: '表观',
})

/** 待处理的检验单据状态(草稿/审批中 = 还没审完) */
const PENDING_DOC_STATES = Object.freeze(['草稿', '审批中'])

/** 检验类型显示名(旧名归一到现名;未知类型原样返回) */
export function inspTypeLabel(type) {
  const t = String(type || '').trim()
  return TYPE_ALIAS[t] || t
}

/** 检验类型短名(未知类型退回显示名) */
export function inspTypeShort(type) {
  const label = inspTypeLabel(type)
  return TYPE_SHORT[label] || label
}

/**
 * 一张检验单的「品质状态」:待检验(草稿) / 待审核(审批中) / 合格 / 不合格 / 其它。
 * 只认单据状态 + 结论;接口没给单据状态时返回空串(界面静默跳过)。
 */
export function docQcState(doc) {
  const st = String(doc?.['单据状态'] || '').trim()
  const concl = String(doc?.['结论'] || '').trim()
  if (st === '已审核') return concl === '不合格' ? '不合格' : '合格'
  if (!PENDING_DOC_STATES.includes(st)) return ''
  return st === '审批中' ? '待审核' : '待检验'
}

/** 该状态是否算「还没做完、要提示品质」 */
export function isPendingQcState(state) {
  return state === '待检验' || state === '待审核'
}

/** 工序步骤里的检验单据数组(结构不对时返回空数组,界面静默降级) */
export function inspDocsOf(step) {
  const docs = step?.['检验']?.['单据']
  return Array.isArray(docs) ? docs.filter((d) => d && typeof d === 'object') : []
}

/**
 * 行级提示条的数据源:**逐单**,每张草稿/审批中的检验单一行。
 *
 * @param {Array} steps 该工单行的「工序步骤」数组
 * @returns {Array<{工序:string, 类型:string, 类型名:string, 短名:string, 单号:string, 状态:string}>}
 *          顺序 = 工序顺序 + 单据顺序(首件在功能之前,与后端 PANELS 顺序一致)
 */
export function pendingInspDocLines(steps) {
  const out = []
  for (const step of Array.isArray(steps) ? steps : []) {
    const op = String(step?.['工序'] || '').trim()
    const before = out.length
    for (const d of inspDocsOf(step)) {
      const state = docQcState(d)
      if (!isPendingQcState(state)) continue
      const type = String(d?.['检验类型'] || '').trim()
      out.push({
        工序: op,
        类型: type,
        类型名: inspTypeLabel(type),
        短名: inspTypeShort(type),
        单号: String(d?.['检验单号'] || '').trim(),
        状态: state,
      })
    }
    // 兜底(2026-12-07):该工序被判「待检验/待审核」但**一张单都没挂上**(出了产出却没建检验单)
    // ⇒ 仍保留一行提示(与改造前的「待品质检验: 成型」信息量一致),不因为拆明细而把这种缺失吞掉。
    // 这一行没有类型/单号,点它只会提示「该工序暂无检验单」——不猜该补哪类单。
    if (out.length === before) {
      const state = String(step?.['检验']?.['状态'] || '').trim()
      if (isPendingQcState(state)) {
        out.push({ 工序: op, 类型: '', 类型名: '', 短名: '', 单号: '', 状态: state })
      }
    }
  }
  return out
}

/** 一组单据的聚合状态:不合格 > 待审核 > 待检验 > 合格 > 空(=需检) */
function groupState(states) {
  if (states.includes('不合格')) return '不合格'
  if (states.includes('待审核')) return '待审核'
  if (states.includes('待检验')) return '待检验'
  if (states.length && states.every((s) => s === '合格')) return '合格'
  return ''
}

/**
 * 工序环下徽标:**按检验类型一枚**(首件 / 功能 / 表观各自独立)。
 *
 * 没有单据时返回空数组,由调用方回退到原来的单枚聚合徽标(向后兼容旧接口),
 * 或按工序「检验.状态」显示「需检」——本函数不猜"该不该有单"。
 *
 * @param {object} step 工序步骤
 * @returns {Array<{类型:string, 类型名:string, 短名:string, 状态:string, 单数:number, 单号:string}>}
 */
export function stepTypeBadges(step) {
  const groups = new Map()
  for (const d of inspDocsOf(step)) {
    const type = String(d?.['检验类型'] || '').trim()
    if (!type) continue
    const key = inspTypeLabel(type)
    if (!groups.has(key)) groups.set(key, { 类型: type, 类型名: key, 短名: inspTypeShort(type), 状态们: [], 单号: '' })
    const g = groups.get(key)
    g.状态们.push(docQcState(d))
    const no = String(d?.['检验单号'] || '').trim()
    if (no && !g.单号) g.单号 = no
  }
  return [...groups.values()].map((g) => ({
    类型: g.类型,
    类型名: g.类型名,
    短名: g.短名,
    状态: groupState(g.状态们),
    单数: g.状态们.length,
    单号: g.单号,
  }))
}
