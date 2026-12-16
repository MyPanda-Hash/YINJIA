/**
 * mobileMode.js — 「手机端 = 只做手机扫码」的运行时开关(2026-12-02)
 *
 * 【用户口径】「手机端的前端只保留手机扫码模块的界面,并且进入界面就是这个界面,
 *   并且每个面版的导航加入图标,方便工人操作。」
 *
 * 为什么要有「模式」这一层:APK 与网页(8090/5173)**共用同一份 frontend/dist**
 * (见 android-cap/README.md:两版安卓包都把整个前端打进 assets/public)。
 * 若直接改菜单/路由,电脑端的整套系统也会跟着只剩手机扫码 —— 那不是用户要的。
 * ⇒ 在运行时判「这是不是手机端」,是则:① 导航只留「手机扫码」;② 落地页 = 「手机扫码」首页;
 *   ③ 抽屉第一屏直接列出各面板(带图标)。电脑端一个字节都不变。
 *
 * 判定顺序(先到先用,任一步都能覆盖):
 *   ① URL 显式指定 —— `?mobile=1` / `?mobile=0`(写进 localStorage,后续刷新沿用)。
 *      现场"用手机浏览器打开网页版"、以及开发机 ego 浏览器验证,都靠它;
 *      要恢复电脑端:`?mobile=0`。
 *   ② 原生壳(APK)始终以扫码首页冷启动，不继承上个账号留下的电脑模式。
 *   ③ 浏览器保留上次的显式指定(`mes_mobile_mode`)。
 *   ④ 手机浏览器 UA(Android 手机 / iPhone / iPod)。**刻意不含 iPad**:
 *      平板常被当成小电脑看报表,不该被锁进扫码作业页。
 */
import { isNative } from './appConfig.js'

/** localStorage 键:`'1'` = 强制手机端模式,`'0'` = 强制电脑端模式(留空 = 自动判定) */
export const MOBILE_MODE_KEY = 'mes_mobile_mode'

/** 手机扫码首页(图标导航)的地址 —— 路由见 router/index.js 里 `/m` 那条 */
export const MOBILE_HOME = '/m'

/** 手机浏览器 UA(不含 iPad,理由见文件头 ④) */
const MOBILE_UA = /Android.*Mobile|iPhone|iPod|Windows Phone|HarmonyOS.*Mobile|MiuiBrowser/i

/** 判定只做一次(URL 参数、localStorage、UA 都是进程级不变的事实) */
let cached = null

/**
 * 当前是否运行在「手机端(只做手机扫码)」。
 *
 * @returns {boolean} true = 导航只剩手机扫码、落地页 = /m、抽屉平铺带图标
 */
export function isMobileMode() {
  if (cached !== null) return cached
  cached = detect()
  return cached
}

function detect() {
  // ① URL 显式开关(?mobile=1 / ?mobile=0):写盘,后续刷新沿用;也方便现场救急切回电脑端
  try {
    const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null
    const v = q ? q.get('mobile') : null
    if (v === '1' || v === '0') {
      try { localStorage.setItem(MOBILE_MODE_KEY, v) } catch { /* 当次显式指定仍有效 */ }
      return v === '1'
    }
  } catch { /* URL 不可用时按平台判定 */ }
  // APK 与浏览器共享前端。保留当次 URL 救急入口，但不得因旧偏好永久错进电脑版。
  if (isNative()) return true
  try {
    const saved = localStorage.getItem(MOBILE_MODE_KEY)
    if (saved === '1') return true
    if (saved === '0') return false
  } catch { /* 无 localStorage(隐私模式等)⇒ 继续自动判定 */ }

  // ④ 手机浏览器
  try {
    const ua = typeof navigator !== 'undefined' ? String(navigator.userAgent || '') : ''
    return MOBILE_UA.test(ua)
  } catch {
    return false
  }
}

/**
 * 显式设置/取消手机端模式(写 localStorage 并即时更新内存里的判定)。
 *
 * @param {boolean} on true = 手机端模式;false = 强制电脑端模式;null = 清除覆盖,回到自动判定
 */
export function setMobileMode(on) {
  try {
    if (on === null || on === undefined) localStorage.removeItem(MOBILE_MODE_KEY)
    else localStorage.setItem(MOBILE_MODE_KEY, on ? '1' : '0')
  } catch { /* 写不进去就只影响下次启动 */ }
  cached = null
  cached = detect()
}

/** 仅供单测:清掉缓存 */
export function __resetMobileModeCache() {
  cached = null
}
