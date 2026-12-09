/**
 * 来料检验单单「数量差异」判定(2026-12-04 用户口径)。
 *
 * <p><b>用户原话</b>：「合格数量与不合格数量总和不等于来料检验单送料数量（在提交审核的时候要弹窗提示，
 * 点确认才可以提交，审核也是一样。）」+「要备注在单据上，不上纸」。
 *
 * <p><b>为什么是"软确认"而不是拦死</b>：差额本身可能是正常业务（少到货、部分样品留检、
 * 不合格待判），拦死会逼现场把差额硬凑成合格；但**一声不响**地过去更糟 ——
 * 检验单下游正是按「合格数量」分流入库、按「不合格数量」分流退料/特采，
 * 差额没人认账就会在入库环节变成"少收了一批货"而无人知晓。
 * ⇒ 提交审批 / 审核 / 审批通过**三个状态推进点**都弹一次窗，点「仍然提交」才继续；
 *    服务端把确认痕迹写进表头「备注」（单据上可见，本单没有打印模板 ⇒ 不上纸）。
 *
 * <p><b>纯函数</b>：只吃「明细行数组」，不碰 DOM / 请求，便于单测（见 inspQtyCheck.test.js）。
 * 判定与后端 `ButtonService.ensureInspOkQtyFilledForAudit` 同口径，只是那边**按库里的行**算
 * （不点保存直接提交也拦得住），这边**按界面上的当前行**算（即时、不用等一次往返）。
 */

/** 后端认的确认标志键（`ButtonService.optionalText(formData, "确认数量差异")`）。改动须两边同步。 */
export const INSP_QTY_CONFIRM_KEY = '确认数量差异'

/** 三个状态推进点：与后端 `ensureInspOkQtyFilledForAudit` 的调用点一致。 */
export const INSP_QTY_ACTIONS = ['提交审批', '审核', '审批通过']

/** 后端拒绝时的提示前缀（前端据此认出"这是数量差异，可以再确认一次"）。 */
export const INSP_QTY_MSG_PREFIX = '检验数量不一致'

/** 面板编码：只有来料检验单吃这条规则。 */
export const INSP_QTY_PANEL = 'QC_INSP'

/** 容差与后端 `1e-9` 同口径（数量列是 decimal(18,4)，浮点比较要留容差）。 */
const EPS = 1e-9

function num(v) {
  if (v === null || v === undefined || v === '') return 0
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

function trim(v) {
  const n = Math.round(num(v) * 10000) / 10000
  return String(n)
}

/**
 * 退掉多余 0 的显示值（1050.0000 → 1050）。
 * @param {*} v
 */
export function qtyText(v) {
  return trim(v)
}

/**
 * 明细里「合格+不合格 ≠ 送检数量」的行。
 *
 * <p>不报的情形（各有专门闸门，别在这里重复烦人）：
 * <ul>
 *   <li>送检数量 ≤ 0 —— 后端有硬闸门（"送检数量必须大于 0"）；</li>
 *   <li>合格数量为空 —— 后端「合格数量不能为空」硬闸门管，弹在这里会被后一句覆盖；</li>
 *   <li>合格+不合格 &gt; 送检 —— 属于录入错误，后端直接拒（不是软确认）。</li>
 * </ul>
 *
 * @param {Array<Object>} rows 明细行（键是中文标签：送检数量 / 合格数量 / 不合格数量 / 物料编码）
 * @returns {Array<{行:number,物料:string,送检:number,合格:number,不合格:number,差:number}>}
 */
export function inspQtyDiffs(rows) {
  const out = []
  const list = Array.isArray(rows) ? rows : []
  list.forEach((r, i) => {
    if (!r) return
    // 2026-12-09:「是否全部入库=是」的行按送检数量全量入库(合格+不合格一起收),
    //   没有"未判定差额"这回事 —— 与后端 ButtonService.ensureInspOkQtyFilledForAudit 同口径。
    if (String(r['是否全部入库'] || '') === '是') return
    const sent = num(r['送检数量'])
    if (sent <= EPS) return
    const okRaw = r['合格数量']
    if (okRaw === null || okRaw === undefined || String(okRaw).trim() === '') return
    const ok = num(okRaw)
    const bad = num(r['不合格数量'])
    if (ok + bad > sent + EPS) return
    const gap = sent - ok - bad
    if (Math.abs(gap) <= EPS) return
    out.push({
      行: i + 1,
      物料: String(r['物料编码'] || '').trim(),
      送检: sent,
      合格: ok,
      不合格: bad,
      差: gap,
    })
  })
  return out
}

/**
 * 弹窗正文（一行一条，末尾给一句"确认后会写进备注"）。
 * @param {Array} diffs {@link inspQtyDiffs} 的返回值
 */
export function inspQtyText(diffs) {
  const list = Array.isArray(diffs) ? diffs : []
  const body = list
    .map((d) => {
      const who = d.物料 ? `${d.物料}` : ''
      return `第${d.行}行 ${who}：送检 ${trim(d.送检)}，合格+不合格 ${trim(d.合格 + d.不合格)}，差 ${trim(d.差)} 未判定`
    })
    .join('；')
  return `${body}。\n\n确认无误可继续；确认记录会写进单据备注，纸面不打印。`
}

/**
 * 这一行是否有可用的差额数据（界面还没载入明细时不要误弹）。
 * @param {Array<Object>} rows
 */
export function hasInspQtyGrid(rows) {
  return Array.isArray(rows) && rows.some((r) => r && r['送检数量'] !== undefined)
}
