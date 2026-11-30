/**
 * round-16.mjs — 「左栏完全显示」验收(2026-12-02 第二轮用户口径)
 *
 * 用户口径:「我需要的是左边这个能够完全显示出来,而不是点展开按钮。需要下面滑动很麻烦」
 * ⇒ 左栏要自动宽到把 6/7 列全部显示完,不靠展开、不靠底部横向滚动条。
 *
 * 复刻现场:把视口压到 **1155×600**(用户截图就是这种窗口),并用 XHR 拦截把返回内容
 * 加长(供应商 12 字 / 采购订单号长号),模拟现场比测试库更宽的数据 —— 只看渲染,不动库。
 *
 * 判据(每个面板都过一遍):
 *   ① grid.scrollWidth - clientWidth ≈ 0(没有横向滚动条 ⇒ 不用滚到列表底部);
 *   ② 最后一列表头的右边缘落在栏宽内(没有被截断);
 *   ③ 栏宽 ≤ 62% 视口(不把右边单据挤没);
 *   ④ 内容再变长(直接改 DOM 文字)→ MutationObserver 触发重拟合,栏宽跟着长;
 *   ⑤ 视口变宽 → 上限跟着变。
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

// 内容加长(只改返回体)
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
              if (r['供应商']) r['供应商'] = '惠州市双嘉科技有限公司(加长测试)';
              if (r['采购订单号']) r['采购订单号'] = 'YJ-20261110-03、YJ-20260923-01、YJ-20260901-07';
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

/** 现场窗口尺寸 */
async function setViewport(w, h) {
  await page.cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false })
  await page.waitForTimeout(800)
}

async function gotoApp(hash, vw, vh) {
  await setViewport(vw, vh)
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
  const ths = [...table.querySelectorAll('thead th')].map((th) => ({
    label: (th.textContent || '').trim(),
    right: Math.round(th.getBoundingClientRect().right),
  }))
  const railBox = rail.getBoundingClientRect()
  const gridBox = grid.getBoundingClientRect()
  return {
    viewport: { w: window.innerWidth, h: window.innerHeight },
    railW: Math.round(railBox.width),
    railLimit62: Math.round(window.innerWidth * 0.62),
    gridOverflowX: Math.round(grid.scrollWidth - grid.clientWidth),
    tableW: Math.round(table.getBoundingClientRect().width),
    headers: ths,
    lastHeaderRight: ths.length ? ths[ths.length - 1].right : null,
    railRight: Math.round(railBox.right),
    lastHeaderInsideRail: ths.length ? ths[ths.length - 1].right <= Math.round(railBox.right) : null,
    rows: rail.querySelectorAll('.dsr-grid tbody tr').length,
    count: (rail.querySelector('.dsr-count')?.textContent || '').trim(),
    firstRow: [...(table.querySelectorAll('tbody tr')[0]?.querySelectorAll('td') || [])].map((td) => (td.textContent || '').trim()),
    gridBoxH: Math.round(gridBox.height),
  }
})

// ═════ 现场尺寸 1155×600 ═════
for (const [hash, tag] of [['#/panelx/list/QC_RECV', 'recv'], ['#/panelx/list/QC_INSP', 'insp']]) {
  await gotoApp(hash, 1155, 600)
  const m = await measure()
  console.log(`=== ${tag} @1155×600(内容加长)===`)
  console.log(JSON.stringify(m, null, 2))
  await shot(`round-16-${tag}-1155`)
}

// ═════ 内容再变长 ⇒ 观察器重拟合 ═════
const before = await measure()
const grew = await page.evaluate(() => {
  const table = document.querySelector('.doc-select-rail .dsr-grid table')
  const cells = table.querySelectorAll('tbody tr td')
  // 找一个数据格,塞一段更长的文字(纯 DOM,验证 MutationObserver → 重拟合)
  const target = [...cells][2]
  if (target) target.textContent = '惠州市双嘉科技有限公司(超长内容触发重拟合测试)'
  return true
})
await page.waitForTimeout(700)
const after = await measure()
console.log('=== 内容变长前后(来料检验单)===')
console.log(JSON.stringify({
  grew,
  beforeRailW: before.railW, afterRailW: after.railW,
  beforeOverflowX: before.gridOverflowX, afterOverflowX: after.gridOverflowX,
  afterLastHeaderInsideRail: after.lastHeaderInsideRail,
}, null, 2))
await shot('round-16-insp-after-grow')

// ═════ 视口变宽后仍然不截断 ═════
await setViewport(1523, 742)
await page.waitForTimeout(900)
const wide = await measure()
console.log('=== 视口放大到 1523×742 ===')
console.log(JSON.stringify({
  railW: wide.railW, railLimit62: wide.railLimit62, gridOverflowX: wide.gridOverflowX,
  lastHeaderInsideRail: wide.lastHeaderInsideRail, rows: wide.rows,
}, null, 2))

await page.cdp('Emulation.clearDeviceMetricsOverride')
await page.waitForTimeout(400)
await task.finish({ keep: [] })
