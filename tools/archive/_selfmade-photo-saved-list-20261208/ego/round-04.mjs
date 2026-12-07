// 2026-12-08 round-04:在 **8090(打包版)** 上复验"每段各自一张卡",并顺带验手机宽度 430px
const OUT = 'C:/Users/Lenovo/ego/selfmade-photo-saved-list-20261208'
const BASE = 'http://127.0.0.1:8090'

const task = await taskSpace('selfmade-photo-saved-list-20261208')
const page = task.page('p1')

async function restore() {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    await page.waitForTimeout(300)
  } catch (e) { console.log('restore skip: ' + e.message) }
}

// 关缓存,否则 8090 的 index-*.js 会被浏览器缓存成旧包(踩过的坑)
try { await page.cdp('Network.enable', {}); await page.cdp('Network.setCacheDisabled', { cacheDisabled: true }) } catch (e) { console.log('cache skip: ' + e.message) }

await page.goto(BASE + '/', { timeout: 30000 })
await page.waitForTimeout(1500)
await page.evaluate(() => { try { localStorage.clear(); sessionStorage.clear() } catch (e) {} })
await page.goto(BASE + '/#/login', { timeout: 30000 })
await page.waitForTimeout(2500)
await restore()

const login = await page.evaluate(() => {
  const setVal = (el, v) => {
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const ins = [...document.querySelectorAll('input')]
  const acc = ins.find((i) => (i.placeholder || '').includes('账号'))
  const pwd = ins.find((i) => (i.placeholder || '').includes('密码'))
  if (!acc || !pwd) return { atLogin: false }
  setVal(acc, 'admin'); setVal(pwd, '123456')
  return { atLogin: true }
})
if (!login.atLogin) { console.log('NOT AT LOGIN'); await task.finish({ keep: [] }); throw new Error('no login form') }
// 登录工厂选测试库
await page.evaluate(() => { const s = document.querySelector('.el-select'); if (s) s.click() })
await page.waitForTimeout(700)
await page.evaluate(() => {
  const o = [...document.querySelectorAll('.el-select-dropdown__item')].find((el) => (el.textContent || '').includes('测试'))
  if (o) o.click()
})
await page.waitForTimeout(400)
await page.evaluate(() => {
  const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').includes('进入系统'))
  if (b) b.click()
})
await page.waitForTimeout(5000)
await restore()

// 手机宽度 430(现场就是手机)
try { await page.cdp('Emulation.setDeviceMetricsOverride', { width: 430, height: 900, deviceScaleFactor: 2, mobile: true }) } catch (e) { console.log('emul skip: ' + e.message) }

await page.goto(BASE + '/#/panelx/list/MOBILE_SELFMADE_PHOTO', { timeout: 30000 })
await page.waitForTimeout(4500)
await restore()

const read = await page.evaluate(() => {
  const cards = [...document.querySelectorAll('.sm-card-group')].map((el) => {
    const r = el.getBoundingClientRect()
    return {
      label: (el.querySelector('.sm-group-lab')?.textContent || '').trim(),
      num: (el.querySelector('.sm-group-num')?.textContent || '').trim(),
      tip: (el.querySelector('.sm-group-tip')?.textContent || '').trim(),
      docs: [...el.querySelectorAll('.sm-doc')].map((d) => (d.querySelector('.sm-doc-no')?.textContent || '').trim()),
      boxTop: Math.round(r.top), boxH: Math.round(r.height),
    }
  })
  return { vw: window.innerWidth, cards, totalDocs: document.querySelectorAll('.sm-doc').length }
})
console.log(JSON.stringify(read, null, 2))
await page.screenshot({ path: OUT + '/round-04-8090-mobile.png', fullPage: true })

// 收起待拍照 → 该卡塌成一条,已完成卡的位置随之上移(证明确实是两张独立卡)
await page.evaluate(() => {
  const g = [...document.querySelectorAll('.sm-group')].find((el) => (el.querySelector('.sm-group-lab')?.textContent || '').includes('待拍照'))
  if (g) g.click()
})
await page.waitForTimeout(700)
const after = await page.evaluate(() => [...document.querySelectorAll('.sm-card-group')].map((el) => ({
  label: (el.querySelector('.sm-group-lab')?.textContent || '').trim(),
  tip: (el.querySelector('.sm-group-tip')?.textContent || '').trim(),
  docs: [...el.querySelectorAll('.sm-doc')].map((d) => (d.querySelector('.sm-doc-no')?.textContent || '').trim()),
  boxH: Math.round(el.getBoundingClientRect().height),
})))
console.log(JSON.stringify(after, null, 2))
await page.screenshot({ path: OUT + '/round-04-8090-mobile-collapsed.png', fullPage: true })

try { await page.cdp('Emulation.clearDeviceMetricsOverride', {}) } catch (e) {}
await task.finish({ keep: [] })
