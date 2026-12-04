/**
 * useDayPlanDateView.js — 「日排产日期列」显示状态(2026-12-04)
 *
 * 把四件事收在一处,两页(工单排产 / 生产工单·列表)调用同一个 composable,避免各写一套:
 *   ① 本机偏好(显示与否 / 查看日期范围 / 默认查看天数)从 localStorage 读、改了就写;
 *   ② 同一账号在**多个页面实例之间共用同一份状态**(见 sharedPrefs 注释);
 *   ③ 传给界面的**实际日期列** = business/dayPlanView.js 的 pickViewDates(纯函数,带单测);
 *   ④ 数量(总列数 / 本次显示的列数)给按钮显示 `日期 2/16`。
 *
 * 口径说明(短列表全出、窗口=离今天最近的 N 列、选了范围只显示范围内)全部在 dayPlanView.js 文件头,
 * 这里只做 vue 状态包装,不重复实现。
 */
import { computed, ref, watch } from 'vue'
import { pickViewDates, readDayViewPrefs, writeDayViewPrefs } from '@/business/dayPlanView'

/**
 * 按账号缓存的**共享**偏好(2026-12-04):
 * 本应用的多页签会把页面实例保留着(切回页签不重新挂载),两页各有一份 composable。
 * 若各自持一个 ref,在「生产工单」把日期列藏了、切回「工单排产」页签还是旧值 ——
 * 用账号当键共用同一个 ref,一个页面改了另一个页面立即跟着变。
 * 存储仍是按账号一份(localStorage),刷新/重开浏览器后由 readDayViewPrefs 读回。
 */
const sharedPrefs = new Map()

function prefsFor(account) {
  const key = account || 'default'
  let p = sharedPrefs.get(key)
  if (!p) {
    p = ref(readDayViewPrefs(key))
    sharedPrefs.set(key, p)
  }
  return p
}

/**
 * @param {() => string} account 取当前登录账号(按账号存本机偏好)
 * @param {import('vue').Ref<string[]>} dates 后端给的日排产日期列(升序)
 * @param {import('vue').Ref<string>} today 后端给的「今天」(yyyy-MM-dd)
 */
export function useDayPlanDateView(account, dates, today) {
  const accountOf = () => {
    const v = typeof account === 'function' ? account() : account?.value
    return String(v || '')
  }
  /** 共享偏好(同账号的所有页面实例同一个 ref) */
  const prefs = prefsFor(accountOf())
  // 改任何一项就落本机(每个实例各挂一个 watcher;写的是同一份值,幂等)
  watch(prefs, (v) => { writeDayViewPrefs(accountOf(), v) }, { deep: true })

  const total = computed(() => (Array.isArray(dates?.value) ? dates.value.length : 0))
  const viewDates = computed(() => pickViewDates(dates?.value || [], { ...prefs.value, today: today?.value ?? '' }))
  const visible = computed(() => viewDates.value.length)
  return { prefs, viewDates, total, visible }
}
