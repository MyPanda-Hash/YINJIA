/**
 * mobileMode.test.js — 「这是不是手机端」的判定单测(2026-12-02)
 *
 * 为什么值得单测:这个判定决定**整套导航与落地页**(只留手机扫码 / 进 APK 就是扫码作业页)。
 * 判错一次的两个后果都很贵:电脑端被锁成扫码机,或者 APK 里还是整套系统的菜单。
 *
 * 覆盖优先级(文件头有完整口径):
 *   `?mobile=1|0`(当次救急)> 原生壳 > 浏览器保存的指定 > 手机 UA
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { MOBILE_MODE_KEY, MOBILE_HOME, isMobileMode, setMobileMode, __resetMobileModeCache } from './mobileMode.js'

/** 每个用例自己铺一遍「浏览器环境」——node 里默认没有 window/localStorage/location */
function env({ search = '', window: win = undefined } = {}) {
  const store = new Map()
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  }
  globalThis.location = { search, protocol: 'http:' }
  if (win === undefined) delete globalThis.window
  else globalThis.window = win
  __resetMobileModeCache()
  return store
}

test('默认(电脑浏览器、无壳、无参数)= 不是手机端', () => {
  env()
  assert.equal(isMobileMode(), false, '电脑端不能被锁成扫码机')
})

test('原生壳(window.YjNative = 手搓壳 APK)= 手机端', () => {
  env({ window: { YjNative: {} } })
  assert.equal(isMobileMode(), true)
})

test('?mobile=1 显式打开:立即生效并写盘(现场用手机浏览器 / 开发机验证都靠它)', () => {
  const store = env({ search: '?mobile=1' })
  assert.equal(isMobileMode(), true)
  assert.equal(store.get(MOBILE_MODE_KEY), '1', '要落盘,否则刷新又回电脑端')
})

test('?mobile=0 在壳里也能强制回电脑端(救急口子,优先级高于壳)', () => {
  const store = env({ search: '?mobile=0', window: { YjNative: {} } })
  assert.equal(isMobileMode(), false, '显式指定优先于自动判定')
  assert.equal(store.get(MOBILE_MODE_KEY), '0')
})

test('上次的显式指定在刷新后仍然生效(URL 上没有参数时)', () => {
  const store = env({ search: '' })
  store.set(MOBILE_MODE_KEY, '1')
  __resetMobileModeCache()
  assert.equal(isMobileMode(), true)
})

test('APK 冷启动及换账号不继承之前的电脑模式，普通浏览器仍可记住', () => {
  for (const win of [{ YjNative: {} }, { Capacitor: { isNativePlatform: () => true } }, {}]) {
    const store = env({ window: win })
    if (!win.YjNative && !win.Capacitor) location.protocol = 'file:'
    store.set(MOBILE_MODE_KEY, '0')
    assert.equal(isMobileMode(), true)
  }
  const store = env()
  store.set(MOBILE_MODE_KEY, '0')
  assert.equal(isMobileMode(), false)
})

test('setMobileMode(null) 清掉覆盖,回到自动判定', () => {
  env({ search: '' })
  setMobileMode(true)
  assert.equal(isMobileMode(), true)
  setMobileMode(null)
  assert.equal(isMobileMode(), false, '清了覆盖就该回到"不是手机端"')
})

test('手机端落地页常量 = /m(路由里那条手机扫码首页)', () => {
  assert.equal(MOBILE_HOME, '/m')
})
