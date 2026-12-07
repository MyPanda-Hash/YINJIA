const task = await taskSpace('yj-occ-col-20261212')
const page = task.page('p1')
const txt = (s) => String(s || '').replace(/\s+/g, ' ').trim()

// 硬刷新绕缓存,直接进采购订单
await page.goto('http://36.140.66.163:8090/?_r=' + Date.now() + '#/panelx/list/PU_ORDER', { timeout: 90000 })
await page.waitForTimeout(9000)

const env = await page.evaluate(() => ({
  chunks: performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /assets\/index-.*\.js/.test(n)),
  railRows: [...document.querySelectorAll('.doc-select-rail tbody tr')].map((r) => (r.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40)).slice(0, 3),
}))
console.log(JSON.stringify(env))

// 选左栏第一张单
const picked = await page.evaluate(() => {
  const tr = document.querySelector('.doc-select-rail tbody tr')
  if (!tr) return false
  tr.click()
  return true
})
console.log('picked=' + picked)
await page.waitForTimeout(3000)

// 打开生单窗
const box = await page.evaluate(() => {
  const g = [...document.querySelectorAll('.tb-group')].find((x) => (x.textContent || '').replace(/\s+/g, '').startsWith('生单'))
  if (!g) return null
  const b = g.querySelector('.tb-main').getBoundingClientRect()
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
})
if (box) await page.mouse.click(box.x, box.y, { label: '打开分批送料' })
await page.waitForTimeout(4000)

// 找一行有占用单据的(占用数量 > 0),双击
const target = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const d = [...document.querySelectorAll('.el-dialog')].find((x) => (x.textContent || '').includes('分批送料'))
  if (!d) return { err: 'no dialog' }
  const ths = [...d.querySelectorAll('.el-table__header th')].map((t) => txt(t))
  const occIdx = ths.indexOf('占用数量')
  const trs = [...d.querySelectorAll('.el-table__body-wrapper tbody tr')]
  for (let i = 0; i < trs.length; i++) {
    const tds = [...trs[i].querySelectorAll('td')]
    const v = occIdx >= 0 ? txt(tds[occIdx]) : ''
    if (v && v !== '-') {
      const b = tds[2].getBoundingClientRect()
      return { row: i + 1, occ: v, x: b.x + b.width / 2, y: b.y + b.height / 2, ths: ths.join('|') }
    }
  }
  return { err: 'no occupied row', ths: ths.join('|') }
})
console.log('target=' + JSON.stringify(target))

if (target.x) {
  await page.dblclick('loc=css:.el-dialog .el-table__body-wrapper tbody tr:nth-child(' + target.row + ') td:nth-child(3)', { label: '双击占用行' })
  await page.waitForTimeout(2500)
  const occ = await page.evaluate(() => {
    const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
    const d = [...document.querySelectorAll('.el-dialog')].find((x) => txt(x.querySelector('.el-dialog__title')) === '占用单据')
    return d ? { sub: txt(d.querySelector('.odd-sub')), items: [...d.querySelectorAll('.odd-item')].map((i) => txt(i)) } : null
  })
  console.log('occDialog=' + JSON.stringify(occ))

  // 点单号跳转
  await page.click('loc=css:.el-dialog .odd-no', { label: '点单号跳转' })
  await page.waitForTimeout(9000)
}

const after = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const rail = document.querySelector('.doc-select-rail')
  const active = rail ? [...rail.querySelectorAll('tr')].find((r) => r.classList.contains('active')) : null
  const visible = [...document.querySelectorAll('.el-dialog')].filter((d) => {
    const b = d.getBoundingClientRect()
    return b.width > 0 && b.height > 0 && getComputedStyle(d).display !== 'none'
  })
  return {
    hash: location.hash,
    activeRow: active ? txt(active).slice(0, 70) : '(无)',
    openDialogs: visible.map((d) => txt(d.querySelector('.el-dialog__title'))),
  }
})
console.log('after=' + JSON.stringify(after, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) {}
await page.screenshot({ path: 'C:/Users/Lenovo/ego/yj-occ-col-20261212/round-18-jump-fixed.png' })
