/**
 * round-10.mjs — 端到端证明「多单只印第一个 + ...」的渲染(2026-12-02)
 *
 * 本机库里那 4 张多单(SL-2026-11-0003/0004/0005/0010)恰好**不在列表返回集合里**
 * (接口 totalSize=258,反复搜单号也命中 0 —— 是既有的列表过滤口径,与本次改动无关),
 * 所以拿不到真数据。本轮不写库、不改代码:用 XHR 拦截把**返回列表里前两行的「采购订单号」
 * 改成库里的真实多单串**,让真组件去渲染它 —— 等价于"库里出现多单时左栏长什么样"。
 *
 * 校对项:
 *   ① 格子文字 = 第一个号 + `...`(第一个号不能多、不能少);
 *   ② 格子 title(鼠标悬停)= **全量**多单串(用户仍能查到被省略的号);
 *   ③ 其它列不受影响(供应商/批次号仍是原值);
 *   ④ 展开大窗里同样是 "…" 显示。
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

// 只改「返回体」,不碰库、不碰请求参数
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
            if (!Array.isArray(list) || list.length < 2) return;
            // 用测试库里真实存在的多单串
            list[0]['采购订单号'] = 'PO-2026-11-0015、PO-2026-11-0016';
            list[1]['采购订单号'] = 'PO-2026-11-0003、PO-2026-11-0004';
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
    await page.waitForTimeout(5500)
    await page.goto('http://localhost:5173/?mobile=0' + hash, { timeout: 40000 })
  }
  await page.waitForTimeout(4000)
}

/** 读左栏前 3 行的每一格(文字 + title) */
async function railCells() {
  return await page.evaluate(() => {
    const rail = document.querySelector('.doc-select-rail')
    const table = rail?.querySelector('.dsr-grid table')
    if (!table) return { found: false }
    const heads = [...table.querySelectorAll('thead th')].map((th) => (th.textContent || '').trim())
    const rows = [...table.querySelectorAll('tbody tr')].slice(0, 3).map((tr) =>
      [...tr.querySelectorAll('td')].map((td) => ({ text: (td.textContent || '').trim(), title: td.getAttribute('title') || '' })))
    return { found: true, heads, rows, count: (rail.querySelector('.dsr-count')?.textContent || '').trim() }
  })
}

// ═════ 送料暂收单 ═════
await gotoApp('#/panelx/list/QC_RECV')
const recv = await railCells()
const poIdx = recv.heads.indexOf('采购订单号')
console.log('=== ① 送料暂收单(左栏前 3 行)===')
console.log('表头 =', JSON.stringify(recv.heads), ' 采购订单号列下标 =', poIdx, ' 共有数据 =', recv.count)
recv.rows.forEach((r, i) => {
  console.log(`  行${i}: 日期=${r[2]?.text} 供应商=${r[3]?.text} 采购订单号[文字]=${JSON.stringify(r[poIdx]?.text)} [title]=${JSON.stringify(r[poIdx]?.title)} 批次号=${r[poIdx + 1]?.text}`)
})
await shot('round-10-recv-po-truncated')

// 展开里同样截断
await page.evaluate(() => {
  const btn = document.querySelector('.doc-select-rail .dsr-head-ops .dsr-coll[title="展开"]')
  if (btn) btn.click()
})
await page.waitForTimeout(1000)
const exp = await page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail.expanded')
  const table = rail?.querySelector('.dsr-grid table')
  const heads = [...table.querySelectorAll('thead th')].map((th) => (th.textContent || '').trim())
  const cells = [...table.querySelectorAll('tbody tr')].slice(0, 2).map((tr) =>
    [...tr.querySelectorAll('td')].map((td) => ({ text: (td.textContent || '').trim(), title: td.getAttribute('title') || '' })))
  const grid = rail?.querySelector('.dsr-grid')
  const rows = rail ? [...rail.querySelectorAll('.dsr-grid tbody tr')] : []
  const g = grid.getBoundingClientRect()
  const visible = rows.filter((tr) => { const r = tr.getBoundingClientRect(); return r.top >= g.top - 1 && r.bottom <= g.bottom + 1 }).length
  return { heads, cells, rows: rows.length, visibleRows: visible, box: rail ? { w: Math.round(rail.getBoundingClientRect().width), h: Math.round(rail.getBoundingClientRect().height) } : null }
})
const epoIdx = exp.heads.indexOf('采购订单号')
console.log('=== ② 展开大窗(前 2 行)===')
exp.cells.forEach((r, i) => console.log(`  行${i}: 采购订单号[文字]=${JSON.stringify(r[epoIdx]?.text)} [title]=${JSON.stringify(r[epoIdx]?.title)}`))
console.log(`  大窗尺寸=${JSON.stringify(exp.box)} 本页行=${exp.rows} 一屏可见=${exp.visibleRows} 行`)
await shot('round-10-recv-expanded-truncated')
await page.keyboard.press('Escape')
await page.waitForTimeout(700)

// ═════ 来料检验单 ═════
await gotoApp('#/panelx/list/QC_INSP')
const insp = await railCells()
const ipoIdx = insp.heads.indexOf('采购订单号')
console.log('=== ③ 来料检验单(左栏前 3 行)===')
console.log('表头 =', JSON.stringify(insp.heads), ' 采购订单号列下标 =', ipoIdx, ' 共有数据 =', insp.count)
insp.rows.forEach((r, i) => {
  console.log(`  行${i}: 物料编码=${r[2]?.text} 采购订单号[文字]=${JSON.stringify(r[ipoIdx]?.text)} [title]=${JSON.stringify(r[ipoIdx]?.title)}`)
})
await shot('round-10-insp-po-truncated')

await page.evaluate(() => {
  const btn = document.querySelector('.doc-select-rail .dsr-head-ops .dsr-coll[title="展开"]')
  if (btn) btn.click()
})
await page.waitForTimeout(1000)
const exp2 = await page.evaluate(() => {
  const rail = document.querySelector('.doc-select-rail.expanded')
  const grid = rail?.querySelector('.dsr-grid')
  const rows = rail ? [...rail.querySelectorAll('.dsr-grid tbody tr')] : []
  const g = grid.getBoundingClientRect()
  const visible = rows.filter((tr) => { const r = tr.getBoundingClientRect(); return r.top >= g.top - 1 && r.bottom <= g.bottom + 1 }).length
  return { rows: rows.length, visibleRows: visible }
})
console.log('=== ④ 来料检验单展开:本页行 =', exp2.rows, ' 一屏可见 =', exp2.visibleRows, '===')
await shot('round-10-insp-expanded')

await task.finish({ keep: [] })
