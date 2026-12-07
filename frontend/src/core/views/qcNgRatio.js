/**
 * 不合格品处理单(制程 QC_BHC / 成品 QC_BHCP)表头两格的口径：
 *   ① 不合格品数量 ≤ 生产量（校验）；
 *   ② 不合格品比例 = 不合格品数量 ÷ 生产量 × 100%（自动计算，纸面不再手填）。
 *
 * 2026-12-03 用户口径（截图红框那两行）：
 *   「不合格数量需要小于等于生产量需要实现校验。不合格品比例自动计算。」
 *
 * 为什么抽成纯函数：同一份口径要被三处用到，写三遍必然漂移 ——
 *   · DocSheet.vue      纸面上「不合格品比例」实时显示派生值 + 「不合格品数量」超限描红；
 *   · PanelxList.vue    保存 / 提交审批前拦一道（后端同样拦，见 ButtonService.normalizeQcBhQtyRatio）；
 *   · qcNgRatio.test.js 单测钉住公式与边界。
 *
 * ⚠ 落库口径以后端为准：前端只负责「看得见 + 拦得住」，后端保存时按同一公式重算，
 *   绕过界面直调 /api/px/callButton 也写不进超限数量、写不进手填比例。
 *   两边的格式必须一致（保留一位小数、去尾零，如 12.5% / 33%），否则保存后纸面数字会跳。
 *   后端对齐点：ButtonService.normalizeQcBhQtyRatio 的 `Math.round(ng / prod * 1000.0) / 10.0`。
 */

/** 数量解析：空 / 非数字 → null。
 *  ⚠ 必须区分「没填」与 0：生产量为空时不能把不合格品数量判成"不超过 0"，
 *  否则用户先填数量后填生产量会被错误地描红/拦下（提示语不同，见 {@link ngQtyIssue}）。 */
export function parseQty(v) {
  if (v === null || v === undefined) return null
  const s = String(v).replace(/,/g, '').trim()
  if (!s) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

/** 数量展示（去尾零）：120.0000 → '120'、12.50 → '12.5'（与后端 trimZero 同观感） */
export function qtyText(n) {
  const v = Number(n)
  if (n === null || n === undefined || !Number.isFinite(v)) return ''
  return String(Math.round(v * 10000) / 10000)
}

/**
 * 不合格品比例 = 不合格品数量 ÷ 生产量 × 100%，保留一位小数。
 *
 * 生产量没填 / ≤ 0、或不合格品数量没填 ⇒ 返回空串（不凭空显示一个 0%：
 * 那会让"还没填"看起来像"没有不合格"）。不合格品数量填 0 是明确值 ⇒ 显示 0%。
 */
export function ngRatioText(prod, ng) {
  const p = parseQty(prod)
  const n = parseQty(ng)
  if (p === null || p <= 0 || n === null) return ''
  return qtyText(Math.round((n / p) * 1000) / 10) + '%'
}

/**
 * 不合格品数量 ≤ 生产量 的校验结果。
 *
 * @returns {null | {code: 'no-prod'} | {code: 'over', ng: number, prod: number}}
 *   · `null`        —— 通过（不合格品数量空 / ≤0 一律通过：空/0 不存在"超过"）；
 *   · `no-prod`     —— 填了不合格品数量，但生产量没填（或 ≤0）：先补生产量；
 *   · `over`        —— 不合格品数量大于生产量，带两边的值用于提示。
 */
export function ngQtyIssue(prod, ng) {
  const n = parseQty(ng)
  if (n === null || n <= 0) return null
  const p = parseQty(prod)
  if (p === null || p <= 0) return { code: 'no-prod' }
  // 用 1e-9 容差：数量是 decimal(18,4)，浮点解析后 100.00000001 这类误差不该被当成超限
  if (n - p > 1e-9) return { code: 'over', ng: n, prod: p }
  return null
}

/**
 * 校验结果 → 人话提示（词条在 i18n locales/en.js）。
 *
 * @param {ReturnType<typeof ngQtyIssue>} issue 校验结果
 * @param {(s: string) => string} tt 翻译函数；不传则原样返回中文（单测用）
 */
export function ngQtyIssueText(issue, tt = (s) => s) {
  if (!issue) return ''
  if (issue.code === 'no-prod') return tt('请先填写生产量（不合格品数量不能大于生产量）')
  return tt('不合格品数量（{n}）不能大于生产量（{p}），请核对后再保存')
    .replace('{n}', qtyText(issue.ng))
    .replace('{p}', qtyText(issue.prod))
}
