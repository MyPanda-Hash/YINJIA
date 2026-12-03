/**
 * 纸面「自动百分比」格(2026-12-03,不合格品处理单(来料) QC_TC_IN)。
 *
 * <p>用户口径(图一):「按百分比自动计数,按填入不合格数量的百分比计数」——
 * 不合格品比例 = 不合格品数量 ÷ 总数量 × 100,<b>由录入的数量自动算</b>,不再手打。</p>
 *
 * <p>为什么单拎成纯函数:纸面「总数量」在库里是**「数量+单位」串**(`2000kg` / `1,200 pcs`,
 * 见 ButtonService.inspRecNgGenerate 的 `totQty + unit`),不是数值列;而比例列是 nvarchar
 * (`40%`)。解析与格式化这两条口径必须可单测,不能埋在 .vue 模板里。</p>
 *
 * <p>与后端同口径:生单时后端写的是 `trimZero(round(bad/tot*1000)/10.0) + '%'`(保留 1 位小数、
 * 去掉多余的 0),这里逐字对齐 —— 否则"打开草稿就被改成另一个值"。</p>
 */

/** 从「数量[+单位]」串里取数值:去掉千分位与空白后取第一段数字(取不到 = null) */
export function leadingQty(value) {
  if (value === null || value === undefined) return null
  const s = String(value).replace(/[,\uFF0C\s]/g, '')
  const m = s.match(/-?\d+(?:\.\d+)?/)
  if (!m) return null
  const n = Number(m[0])
  return Number.isFinite(n) ? n : null
}

/** 数字 → 去掉多余 0 的字符串(40 → '40'、33.3 → '33.3'、100.0 → '100') */
function trimZero(n) {
  return String(Math.round(n * 1000) / 1000)
}

/**
 * 比例文本:`'40%'`。
 * 算不出(分子为空 / 分母为空或 ≤ 0)返回 `''` —— 调用方据此**保留原值**,不要写成 '0%'。
 *
 * @param {number|string} numValue 分子(不合格品数量,允许 '2000' 这种串)
 * @param {number|string} denValue 分母(总数量,允许 '2000kg' 这种「数量+单位」串)
 * @returns {string} 例:40 / 200 → '20%';1 / 3 → '33.3%'
 */
export function ratioPercentText(numValue, denValue) {
  const num = leadingQty(numValue)
  const den = leadingQty(denValue)
  if (num === null || den === null || den <= 0) return ''
  return trimZero(Math.round((num / den) * 1000) / 10) + '%'
}

/**
 * 纸面配置里所有声明了 `autoPercent` 的格子(渲染层与监视器共用同一份枚举)。
 * @param {object} config docSheetConfigs 里的纸面配置
 * @returns {Array<{key:string,autoPercent:{num:string,den:string}}>}
 */
export function autoPercentCells(config) {
  const out = []
  for (const row of (config && config.rows) || []) {
    for (const cell of (row && row.cells) || []) {
      if (!cell || !cell.key || !cell.autoPercent) continue
      const { num, den } = cell.autoPercent
      if (!num || !den) continue
      out.push(cell)
    }
  }
  return out
}
