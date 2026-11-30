/**
 * round-17.mjs — 复验「左栏零横滑」(2026-12-02 第二轮)
 * round-16 的结论:栏宽按「表格自然宽 +1」定,但纵向滚动条吃 4px ⇒ 仍剩 3~5px 横向滚动量。
 * 本轮改成 +8 后复测:1155×600 与 1523×742 两种窗口、两张单,判据
 *   ① gridOverflowX === 0(≤1 的取整误差可忽略)
 *   ② 最后一列表头右边缘 ≤ 栏右边缘
 *   ③ 内容再变长(真实翻页:改 RETURN 内容后按下一页)仍能重拟合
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
    const OrigOpen = XMLHttpRequest.prototype.open;
    const OrigSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (m, u) { this.__u = String(u); return OrigOpen.apply(this, arguments); };
    XMLHttpRequest.prototype.send = function (body) {
      const self = this;
      if (self.__u.indexOf('queryFormDataList') >= 0) {
        self.addEventListener('readystatechange', function () {
          if (self.readyState !== 4 || self.status !== 200) return;
          try {
            const j = JSON.parse(self.responseText);
            const list = j && j.data && j.data.list;
            if (!Array.isArray(list)) return;
            for (const r of list) {
              if (r['供应商']) r['供应商'] = '惠州市双嘉科技有限公司';
              if (r['物料名称']) r['物料名称'] = '鑫恒脱硫(80-250)';
            }
            const txt = JSON.stringify(j);
            Object.defineProperty(self, 'responseText', { get: function () { return txt; }, configurable: true });
            Object.defineProperty(self, 'response', { get: function () { return txt; }, configurable: true });
          } catch (e) {}
        });
      }
      return OrigSend.apply(this, arguments);
    };
  })();
  `,
})

async function setViewport(w, h) {
  await page.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false })
  await page.waitForTimeout(700)
}

async function gotoApp(hash) {
  await page.goto('http://localhost:5173/?mobile=0' + hash, { timeout: 40000 })
  await page.waitForTimeout(3000)
  const atLogin = await page.evaluate(() => !!document.querySelector('input[placeholder*="密码"]'))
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
    await page.goto('http://localhost:5173/?mobile=0' + hash, { timeout: 40000 })
  }
  await page.waitForTimeout(4500)
  try {
    await page.waitForFunction(() => {
      const rail = document.querySelector('.doc-select-rail')
      const rows = rail ? rail.querySelectorAll('.dsr-grid tbody tr') : []
      return rows.length > 0 && !(rows.length === 1 && (rows[0].textContent || '').includes('暂无数据'))
    }, undefined, { timeout: 20000 })
  } catch { console.log('  (行未就绪)') }
  await page.waitForTimeout(600)
}

const measure = () => page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail')
  if (!rail) return { found: false }
  const grid = rail.querySelector('.dsr-grid')
  const table = rail.querySelector('.dsr-grid table')
  const ths = [...table.querySelectorAll('thead th')]
  const railR = Math.round(rail.getBoundingClientRect().right)
  const lastRight = ths.length ? Math.round(ths[ths.length - 1].getBoundingClientRect().right) : null
  return {
    viewport: { w: window.innerWidth, h: window.innerHeight },
    railW: Math.round(rail.getBoundingClientRect().width),
    cap62: Math.round(window.innerWidth * 0.62),
    gridOverflowX: Math.round(grid.scrollWidth - grid.clientWidth),
    lastHeaderRight: lastRight,
    railRight: railR,
    fits: lastRight !== null && lastRight <= railR,
    headerCount: ths.length,
    rows: rail.querySelectorAll('.dsr-grid tbody tr').length,
    count: (rail.querySelector('.dsr-count')?.textContent || '').trim(),
  }
})

for (const [vw, vh] of [[1155, 600], [1523, 742]]) {
  for (const [hash, tag] of [['#/panelx/list/QC_RECV', 'recv'], ['#/panelx/list/QC_INSP', 'insp']]) {
    await setViewport(vw, vh)
    await gotoApp(hash)
    const m = await measure()
    const ok = m.gridOverflowX <= 1 && m.fits
    console.log(`${tag} @${vw}×${vh}: ${ok ? 'PASS' : 'FAIL'}  ` + JSON.stringify(m))
    if (vw === 1155) await shot(`round-17-${tag}-1155`)
  }
}

// 翻页后(内容不同)仍不横滑
await setViewport(1155, 600)
await page.evaluate(() => {
  const btn = [...document.querySelectorAll('.drp .drp-btn')].find((b) => b.getAttribute('title') === '下一页')
  if (btn) btn.click()
})
await page.waitForTimeout(2500)
const afterPage = await measure()
console.log('翻到第 2 页 @1155×600: ' + JSON.stringify(afterPage))
await shot('round-17-insp-page2')

await page.cdp('Emulation.clearDeviceMetricsOverride')
await page.waitForTimeout(400)
await task.finish({ keep: [] })
