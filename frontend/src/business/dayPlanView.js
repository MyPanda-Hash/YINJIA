/**
 * dayPlanView.js — 日排产「日期列」显示窗口 + 本机偏好(2026-12-04)
 *
 * 用户口径(2026-12-04,截图:「工单排产 · 排产明细——3号车间」,红框圈住 11-17 / 12-02 两列):
 *   「排产日期需要增加按钮可以隐藏日期,选择日期查看,可设置默认查看天数。
 *     当当前排产日期小于默认天数的时候就按原来形式显示」
 * ⇒ 工单排产 / 生产工单·列表两页的**日排产日期列**(后端按数据生成,最多 160 列,见
 *   WorkOrderDayPlanService.MAX_COLUMNS)不再只能靠「列设置」里的伪列整组关掉:
 *   给一个直接按钮 = 隐藏日期列 / 选日期范围查看 / 改默认查看天数。
 *
 * 三条硬口径(改这些等于改用户口径,先对照上面的原话):
 *   ① **短列表不动**:日期列数量 ≤ 默认查看天数 ⇒ 原样全出(「当当前排产日期小于默认天数的时候
 *      就按原来形式显示」)。只有列数比设置多时才截断 —— 用户担心的是"列太多",不是"藏掉数据"。
 *   ② **截断窗口 = 离今天最近的 N 列**(今天及以后优先,不够 N 列时用最近的历史日期往前补):
 *      不能只取「今天起往后 N 天」—— 排产区间大量落在过去/今天(日期列本来就是按数据生成的),
 *      那样会只剩 1~2 列,历史列全被吞掉,与"看排产"相反;取"最近的 N 列"两端都顾得上。
 *   ③ **显式选了日期范围 ⇒ 只显示范围内的列**(用户主动挑的,不再套 ① 的"全出"兜底),
 *      选到没有日期的空档则返回空数组,由界面提示「所选日期范围内没有日期列」。
 *
 * 偏好按账号存本机 localStorage(与「默认打印天数」同一套做法,见 WorkOrderBoard 的 PLAN_DAYS_KEY):
 *   key = yj.dayPlanView.<账号>,值 = { shown, range:['YYYY-MM-DD','YYYY-MM-DD'] | [], days }
 *   只影响本机这个账号;「列设置」里那份是**全用户共享**的整组显隐,两个入口互不覆盖
 *   (伪列关掉时本按钮打开也不显示,界面会给提示,不装作生效)。
 *
 * 本模块只有纯函数 + 存储读写(**无 Vue 依赖**),单测见 dayPlanView.test.js;
 * 页面侧状态在 core/ui/useDayPlanDateView.js,控件在 core/ui/DayPlanDateFilter.vue。
 */

/** 默认查看天数可设范围(后端日期列上限 160,给到 200 = 想要"全部"时设大一点即可) */
export const DAY_VIEW_DAYS_MIN = 1
export const DAY_VIEW_DAYS_MAX = 200
/** 出厂默认查看天数(用户 2026-12-04 只要求"可设置",没指定初值;15 天 = 半个月的排产窗口) */
export const DAY_VIEW_DEFAULT_DAYS = 15
/** localStorage 键前缀(实际键 = 前缀 + '.' + 登录账号) */
export const DAY_VIEW_PREF_KEY = 'yj.dayPlanView'

/** 严格的 yyyy-MM-dd(日期列本身来自后端 LocalDate.toString(),不会带时间) */
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/

/** 天数夹到 [1, 200];空/非法 ⇒ 默认 15(清空输入框时 el-input-number 抛 null,不把 NaN/0 带进 slice) */
export function clampViewDays(v) {
  if (v === null || v === undefined || v === '') return DAY_VIEW_DEFAULT_DAYS
  const n = Math.trunc(Number(v))
  if (!Number.isFinite(n)) return DAY_VIEW_DEFAULT_DAYS
  return Math.min(Math.max(n, DAY_VIEW_DAYS_MIN), DAY_VIEW_DAYS_MAX)
}

/**
 * 归一日期范围:只认 yyyy-MM-dd,反序自动交换,两端都可空(空 = 那端不设限)。
 * 两端全空 ⇒ [] (= 没有选范围,回到"默认查看天数"口径)。
 */
export function normalizeRange(range) {
  const arr = Array.isArray(range) ? range : []
  let from = DAY_RE.test(String(arr[0] ?? '')) ? String(arr[0]) : ''
  let to = DAY_RE.test(String(arr[1] ?? '')) ? String(arr[1]) : ''
  if (from && to && from > to) [from, to] = [to, from]
  return (from || to) ? [from, to] : []
}

/**
 * 本次要显示的日期列(升序,原样保留日期字符串)。
 *
 * @param {string[]} dates  后端给的日排产日期列(升序)
 * @param {{shown?:boolean, range?:string[], days?:number, today?:string}} [opts]
 *        shown=false ⇒ 整组隐藏(空数组);
 *        range 非空 ⇒ 只留范围内的列(口径 ③);
 *        否则列数 ≤ days ⇒ 全出(口径 ①),列数 > days ⇒ 离今天最近的 days 列(口径 ②)。
 * @returns {string[]}
 */
export function pickViewDates(dates = [], opts = {}) {
  const list = Array.isArray(dates) ? dates.filter((d) => typeof d === 'string' && DAY_RE.test(d)) : []
  if (!list.length) return []
  if (opts.shown === false) return []
  const range = normalizeRange(opts.range)
  if (range.length) {
    const [from, to] = range
    return list.filter((d) => (!from || d >= from) && (!to || d <= to))
  }
  const n = clampViewDays(opts.days)
  if (list.length <= n) return list.slice()
  // 数据/老接口没给「今天」⇒ 不猜窗口,按原来全出(宁可多显示,不可凭空藏列)
  const today = DAY_RE.test(String(opts.today ?? '')) ? String(opts.today) : ''
  if (!today) return list.slice()
  // 第一个 ≥ 今天的列;全是历史 ⇒ idx = 列表末尾(取最后 N 列)
  let idx = list.findIndex((d) => d >= today)
  if (idx < 0) idx = list.length
  // start = min(今天的位置, 末尾往前数 N 列):往后够 N 列就从今天起;不够就往前补齐
  const start = Math.min(idx, list.length - n)
  return list.slice(start, start + n)
}

/** 本机偏好键(按登录账号分开;没账号时用 default,与「默认打印天数」同口径) */
export function dayViewPrefKey(account) {
  return DAY_VIEW_PREF_KEY + '.' + (account || 'default')
}

/** 默认偏好(= 没存过/存坏了时的回退:显示、按默认天数、不选范围 ⇒ 与改造前一致) */
export function defaultDayViewPrefs() {
  return { shown: true, range: [], days: DAY_VIEW_DEFAULT_DAYS }
}

/**
 * 读本机偏好。任何异常(localStorage 不可用/JSON 坏了/字段类型不对)一律回退默认值,
 * 绝不让一个坏键把日期列弄没(用户最怕的就是"打开就看不到日期")。
 * @param {string} account 登录账号
 * @param {Storage} [storage] 测试注入;缺省 window.localStorage
 */
export function readDayViewPrefs(account, storage) {
  const fallback = defaultDayViewPrefs()
  let raw = null
  try { raw = (storage || globalThis.localStorage)?.getItem(dayViewPrefKey(account)) } catch { return fallback }
  if (!raw) return fallback
  try {
    const o = JSON.parse(raw)
    if (!o || typeof o !== 'object') return fallback
    return {
      shown: o.shown !== false,
      range: normalizeRange(o.range),
      days: clampViewDays(o.days),
    }
  } catch { return fallback }
}

/**
 * 写本机偏好(隐私模式/存储满时静默失败 —— 本会话照旧生效,不弹错吓人)。
 * 写出去的一定是**归一后**的值:范围已交换/清掉非法项、天数已夹到 [1,200]。
 */
export function writeDayViewPrefs(account, prefs, storage) {
  const o = prefs || {}
  const clean = {
    shown: o.shown !== false,
    range: normalizeRange(o.range),
    days: clampViewDays(o.days),
  }
  try { (storage || globalThis.localStorage)?.setItem(dayViewPrefKey(account), JSON.stringify(clean)) } catch { /* 忽略 */ }
  return clean
}
