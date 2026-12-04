/**
 * dayPlanView.test.js — 「日排产日期列」显示窗口 / 本机偏好单测(2026-12-04)
 *
 * 钉住的边界(改这些等于改用户口径,先看 dayPlanView.js 文件头三条硬口径):
 *   · 短列表不动:日期列数量 ≤ 默认查看天数 ⇒ 原样全出(用户原话「当当前排产日期小于默认天数的时候
 *     就按原来形式显示」);
 *   · 长列表窗口 = 离今天最近的 N 列(今天及以后优先,不够 N 列往前补历史);
 *   · 显式日期范围 ⇒ 只留范围内(含边界),范围反序自动交换,范围空档 ⇒ 空数组;
 *   · 显隐偏好坏键/存储不可用 ⇒ 回默认(显示 + 默认天数),绝不把日期列弄没。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DAY_VIEW_DEFAULT_DAYS,
  DAY_VIEW_DAYS_MAX,
  DAY_VIEW_DAYS_MIN,
  clampViewDays,
  dayViewPrefKey,
  normalizeRange,
  pickViewDates,
  readDayViewPrefs,
  writeDayViewPrefs,
} from './dayPlanView.js'

/** 造一段连续日期(含首尾),等价后端 LocalDate 升序列表 */
function days(from, n) {
  const out = []
  const d = new Date(`${from}T00:00:00Z`)
  for (let i = 0; i < n; i++) {
    out.push(d.toISOString().slice(0, 10))
    d.setUTCDate(d.getUTCDate() + 1)
  }
  return out
}

const shortList = ['2026-11-17', '2026-12-02']

test('短列表(≤ 默认查看天数)原样全出,含历史日期', () => {
  // 今天 12-02、列表里 11-17 是历史列 —— 仍要全出(用户口径:小于默认天数按原来显示)
  assert.deepEqual(pickViewDates(shortList, { days: 15, today: '2026-12-02' }), shortList)
  // 边界:列数 = 天数 ⇒ 不算"超过",也全出
  const exact = days('2026-12-01', 3)
  assert.deepEqual(pickViewDates(exact, { days: 3, today: '2026-12-01' }), exact)
})

test('隐藏日期列 ⇒ 空数组(其它口径都不生效)', () => {
  assert.deepEqual(pickViewDates(shortList, { shown: false, days: 15, today: '2026-12-02' }), [])
  assert.deepEqual(pickViewDates(days('2026-12-01', 40), { shown: false, range: ['2026-12-01', '2026-12-31'] }), [])
})

test('长列表从今天起往后取 N 列', () => {
  const list = days('2026-12-01', 40)
  const out = pickViewDates(list, { days: 7, today: '2026-12-10' })
  assert.equal(out.length, 7)
  assert.equal(out[0], '2026-12-10')
  assert.equal(out[out.length - 1], '2026-12-16')
})

test('长列表今天在后面(今天以后不够 N 列)⇒ 往前补历史,补齐 N 列', () => {
  const list = days('2026-11-01', 40)   // 11-01 ~ 12-10
  const out = pickViewDates(list, { days: 15, today: '2026-12-05' })
  assert.equal(out.length, 15)
  // 末尾必须还有今天(12-05)以及之后的列:窗口不是"今天起 15 天",而是"最近 15 列"
  assert.ok(out.includes('2026-12-05'))
  assert.equal(out[out.length - 1], '2026-12-10')
  assert.equal(out[0], '2026-11-26')
})

test('长列表全是历史 ⇒ 取最后 N 列(不返回空)', () => {
  const list = days('2026-11-01', 30)
  const out = pickViewDates(list, { days: 5, today: '2026-12-04' })
  assert.deepEqual(out, list.slice(-5))
})

test('没有「今天」(数据没回来/老接口)⇒ 不猜窗口,全出', () => {
  const list = days('2026-12-01', 40)
  assert.deepEqual(pickViewDates(list, { days: 5 }), list)
})

test('显式日期范围 ⇒ 只留范围内(含边界,反序自动交换)', () => {
  const list = days('2026-11-25', 20)   // 11-25 ~ 12-14
  assert.deepEqual(pickViewDates(list, { range: ['2026-12-01', '2026-12-03'], days: 15 }), ['2026-12-01', '2026-12-02', '2026-12-03'])
  assert.deepEqual(pickViewDates(list, { range: ['2026-12-03', '2026-12-01'], days: 15 }), ['2026-12-01', '2026-12-02', '2026-12-03'])
  // 只有一端 ⇒ 那端单向过滤
  assert.deepEqual(pickViewDates(list, { range: ['2026-12-13', ''] }), ['2026-12-13', '2026-12-14'])
  // 范围空档 ⇒ 空数组(界面提示「所选日期范围内没有日期列」)
  assert.deepEqual(pickViewDates(list, { range: ['2027-01-01', '2027-01-31'] }), [])
})

test('非法日期/空输入 ⇒ 空数组,不抛异常', () => {
  assert.deepEqual(pickViewDates([], { days: 7 }), [])
  assert.deepEqual(pickViewDates(null, { days: 7 }), [])
  assert.deepEqual(pickViewDates(['', null, '2026-12-02', 'x'], { days: 7, today: '2026-12-02' }), ['2026-12-02'])
})

test('normalizeRange:只认 yyyy-MM-dd,反序交换,全空 ⇒ []', () => {
  assert.deepEqual(normalizeRange(['2026-12-05', '2026-12-01']), ['2026-12-01', '2026-12-05'])
  assert.deepEqual(normalizeRange(['2026-12-01', '']), ['2026-12-01', ''])
  assert.deepEqual(normalizeRange(['bad', '2026-12-01T00:00:00']), [])
  assert.deepEqual(normalizeRange(null), [])
  assert.deepEqual(normalizeRange([]), [])
})

test('clampViewDays:夹到 [1,200],空/非法 ⇒ 默认 15', () => {
  assert.equal(clampViewDays(0), DAY_VIEW_DAYS_MIN)
  assert.equal(clampViewDays(-5), DAY_VIEW_DAYS_MIN)
  assert.equal(clampViewDays(999), DAY_VIEW_DAYS_MAX)
  assert.equal(clampViewDays('abc'), DAY_VIEW_DEFAULT_DAYS)
  assert.equal(clampViewDays(null), DAY_VIEW_DEFAULT_DAYS)
  assert.equal(clampViewDays(12.9), 12)
  assert.equal(clampViewDays('7'), 7)
})

test('本机偏好:写→读一致(按账号分键),坏键/存储不可用回默认', () => {
  const mem = new Map()
  const storage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
  }
  // 没存过 ⇒ 默认(显示 + 默认天数 + 不选范围)
  assert.deepEqual(readDayViewPrefs('admin', storage), { shown: true, range: [], days: DAY_VIEW_DEFAULT_DAYS })
  // 写出去的是归一后的值(反序范围自动交换、天数夹紧)
  writeDayViewPrefs('admin', { shown: false, range: ['2026-12-09', '2026-12-01'], days: 999 }, storage)
  assert.deepEqual(readDayViewPrefs('admin', storage), { shown: false, range: ['2026-12-01', '2026-12-09'], days: DAY_VIEW_DAYS_MAX })
  // 按账号分键:别的账号读不到
  assert.deepEqual(readDayViewPrefs('other', storage), { shown: true, range: [], days: DAY_VIEW_DEFAULT_DAYS })
  assert.ok(mem.has(dayViewPrefKey('admin')))
  // 坏 JSON ⇒ 回默认,不抛
  mem.set(dayViewPrefKey('bad'), '{oops')
  assert.deepEqual(readDayViewPrefs('bad', storage), { shown: true, range: [], days: DAY_VIEW_DEFAULT_DAYS })
  // 存储不可用(隐私模式)⇒ 读写都不抛,读回默认
  const broken = { getItem() { throw new Error('denied') }, setItem() { throw new Error('denied') } }
  assert.deepEqual(readDayViewPrefs('admin', broken), { shown: true, range: [], days: DAY_VIEW_DEFAULT_DAYS })
  assert.doesNotThrow(() => writeDayViewPrefs('admin', { shown: false }, broken))
})
