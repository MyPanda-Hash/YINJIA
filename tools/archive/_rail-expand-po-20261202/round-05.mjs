/**
 * round-05.mjs — 用 XHR 拦截看清「送料暂收单列表为什么 0 条」(2026-12-02)
 *
 * round-04 的 403 是我自己的误报:page.fetch 不带应用的身份头(axios 走 header),
 * 页面上其实已登录(admin / 测试库)。真实症状:左栏「共有数据 0 条」+ 右侧一直转圈。
 * 本轮:注入 XHR 记录器(addScriptToEvaluateOnNewDocument,赶在应用发请求之前),
 * 重新进面板,把 /api/px/* 的 URL、状态码、响应前 400 字抓出来。
 */
const task = await taskSpace('rail-expand-po-20261202')
const page = task.page('p1')
const OUT = 'C:/Users/Lenovo/ego/rail-expand-po-20261202'

async function shot(name) {
  try {
    const w = await page.cdp('Browser.getWindowForTarget', {})
    if (w && w.windowId) {
      await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
    }
    await page.waitForTimeout(400)
  } catch (e) { console.log('restore skip: ' + e.message) }
  await page.screenshot({ path: `${OUT}/${name}.png` })
}

await page.cdp('Page.addScriptToEvaluateOnNewDocument', {
  source: `
  (function () {
    window.__reqs = [];
    window.__errs = [];
    const OrigOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (m, u) { this.__m = m; this.__u = u; return OrigOpen.apply(this, arguments); };
    const OrigSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function (body) {
      const self = this;
      this.addEventListener('loadend', function () {
        try {
          window.__reqs.push({
            m: self.__m, u: String(self.__u).slice(0, 160), status: self.status,
            req: String(body || '').slice(0, 260),
            resp: String(self.responseText || '').slice(0, 300),
          });
        } catch (e) {}
      });
      return OrigSend.apply(this, arguments);
    };
    window.addEventListener('error', function (e) { window.__errs.push(String(e.message)); });
    window.addEventListener('unhandledrejection', function (e) { window.__errs.push('rejection: ' + String(e.reason && e.reason.message || e.reason)); });
  })();
  `,
})

await page.goto('http://localhost:5173/?mobile=0#/panelx/list/QC_RECV', { timeout: 40000 })
await page.waitForTimeout(3000)

// 工号/密码 + 工厂
const atLogin = await page.evaluate(() => !!document.querySelector('input[placeholder*="密码"]'))
console.log('at login =', atLogin)
if (atLogin) {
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
  await page.waitForTimeout(700)
  const needFactory = await page.evaluate(() => (document.body.innerText || '').includes('请选择登录工厂'))
  if (needFactory) {
    await page.click('.el-select')
    await page.waitForTimeout(700)
    await page.click('.el-select-dropdown__item')
    await page.waitForTimeout(400)
  }
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').includes('进入系统'))
    if (btn) btn.click()
  })
  await page.waitForTimeout(6000)
}

// 再进一次面板(确保走完整 load),等久一点
await page.goto('http://localhost:5173/?mobile=0#/panelx/list/QC_RECV', { timeout: 40000 })
await page.waitForTimeout(10000)

const reqs = await page.evaluate(() => (window.__reqs || []).filter((r) => /\/api\/px\//.test(r.u)))
console.log('=== /api/px/* 请求(' + reqs.length + ')===')
for (const r of reqs) {
  console.log(`${r.m} ${r.u} → ${r.status}`)
  if (/queryFormDataList|getPanelConfig/.test(r.u)) {
    console.log('   req:', r.req)
    console.log('   resp:', r.resp)
  }
}
const errs = await page.evaluate(() => (window.__errs || []).slice(0, 10))
console.log('=== 页面错误 ===')
console.log(JSON.stringify(errs, null, 2))

const state = await page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail')
  return {
    hash: location.hash,
    factory: (document.querySelector('.topbar')?.innerText || '').replace(/\s+/g, ' ').slice(0, 40),
    railTitle: (rail?.querySelector('.dsr-title')?.textContent || '').trim(),
    count: (rail?.querySelector('.dsr-count')?.textContent || '').trim(),
    rows: rail ? [...rail.querySelectorAll('.dsr-grid tbody tr')].length : 0,
    loading: !!document.querySelector('.el-loading-mask'),
    toasts: [...document.querySelectorAll('.el-message')].map((m) => (m.textContent || '').trim()),
  }
})
console.log('=== 面板状态 ===')
console.log(JSON.stringify(state, null, 2))
await shot('round-05-recv-state')

await task.finish({ keep: [] })
