/**
 * round-44.mjs — 给每条页签的 title 装 setter,抓「谁改的、从哪一行改的」(2026-11-30)
 *
 * round-43 已确认:改标题是**直接赋值**(mutation.type = 'direct'),不是走 open()。
 * 本轮把每个 tab 对象的 title 变成访问器,写入时记录 JSON.stringify 后的调用栈,直接定位到文件:行。
 */
const task = await taskSpace('rail-expand-po-20261202')
const page = task.page('p1')
const OUT = 'C:/Users/Lenovo/ego/rail-expand-po-20261202'
const BASE = 'http://36.140.66.163:8090'

async function loginIfNeeded() {
  const atLogin = await page.evaluate(() => !!document.querySelector('input[placeholder*="密码"]'))
  if (!atLogin) return false
  await page.evaluate(() => {
    const setVal = (el, v) => {
      const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      s.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
    }
    const ins = [...document.querySelectorAll('input')]
    const acc = ins.find((i) => (i.placeholder || '').includes('账号'))
    const pwd = ins.find((i) => (i.placeholder || '').includes('密码'))
    if (acc) setVal(acc, 'admin')
    if (pwd) setVal(pwd, '123456')
  })
  await page.waitForTimeout(800)
  const needFactory = await page.evaluate(() => (document.body.innerText || '').includes('请选择登录工厂'))
  if (needFactory) {
    await page.evaluate(() => document.querySelector('.el-select')?.click())
    await page.waitForTimeout(900)
    await page.evaluate(() => {
      const list = [...document.querySelectorAll('.el-select-dropdown__item')]
      const formal = list.find((i) => /YINJIA-MES/.test(i.textContent || '') && !/测试/.test(i.textContent || ''))
      ;(formal || list[0])?.click()
    })
    await page.waitForTimeout(400)
  }
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(7000)
  return true
}

await page.cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
await page.waitForTimeout(300)
await page.goto(BASE + '/?mobile=0#/dashboard', { timeout: 60000 })
await page.waitForTimeout(3000)
await loginIfNeeded()

for (const code of ['QC_RECV', 'PURCHASE_IN', 'QC_INSP', 'PU_ORDER']) {
  await page.goto(BASE + '/?mobile=0#/panelx/list/' + code, { timeout: 60000 })
  await page.waitForTimeout(3200)
}

// 给每条页签的 title 装访问器(记录每次写入 + 调用栈)
const armed = await page.evaluate(() => {
  const pinia = document.querySelector('#app')?.__vue_app__?.config?.globalProperties?.$pinia
  const s = pinia._s.get('tabs')
  window.__titleLog = []
  const wrap = (tab) => {
    if (tab.__wrapped) return
    const v = tab.title
    let val = v
    Object.defineProperty(tab, 'title', {
      configurable: true,
      enumerable: true,
      get() { return val },
      set(nv) {
        if (nv !== val) {
          const stack = (new Error().stack || '').split('\n').slice(1, 6).join(' ⏎ ')
          window.__titleLog.push({ path: tab.path, from: val, to: nv, stack })
        }
        val = nv
      },
    })
    tab.__wrapped = true
  }
  s.tabs.forEach(wrap)
  // 新开的页签也要装:监听 tabs 数组变化后补装
  window.__wrapTimer = setInterval(() => s.tabs.forEach(wrap), 300)
  return { tabs: s.tabs.map((t) => `${t.title}@${t.path}`) }
})
console.log('已装探针 =', JSON.stringify(armed))

for (let round = 0; round < 3; round++) {
  for (let i = 0; i < 4; i++) {
    await page.evaluate((idx) => { document.querySelectorAll('.tabsbar .tab')[idx]?.click() }, i)
    await page.waitForTimeout(800)
  }
}

const log = await page.evaluate(() => {
  clearInterval(window.__wrapTimer)
  return window.__titleLog || []
})
console.log('=== title 写入日志(' + log.length + ' 条)===')
for (const e of log.slice(0, 20)) {
  console.log(`• ${e.path}\n    ${JSON.stringify(e.from)} → ${JSON.stringify(e.to)}\n    ${e.stack}`)
}
console.log('=== 最终 state ===')
console.log(JSON.stringify(await page.evaluate(() => {
  const pinia = document.querySelector('#app')?.__vue_app__?.config?.globalProperties?.$pinia
  const s = pinia._s.get('tabs').$state
  return { active: s.active, tabs: s.tabs.map((t) => `${t.title}@${t.path}`) }
}), null, 2))
await task.finish({ keep: [] })
