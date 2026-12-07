const task = await taskSpace('yj-occ-col-20261212')
const page = task.page('p1')

// 硬刷新绕缓存(刚换 jar) → 深链打开「可用 50 / 可送上限 75」那张单
await page.goto('http://36.140.66.163:8090/?_r=' + Date.now() + '#/panelx/list/PU_ORDER?docNo=YJ-20261205-03', { timeout: 90000 })
await page.waitForTimeout(10000)

const env = await page.evaluate(() => ({
  chunks: performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /assets\/index-.*\.js/.test(n)),
  active: (() => {
    const r = document.querySelector('.doc-select-rail')
    const a = r ? [...r.querySelectorAll('tr')].find((x) => x.classList.contains('active')) : null
    return a ? (a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 50) : '(无)'
  })(),
}))
console.log(JSON.stringify(env))

const box = await page.evaluate(() => {
  const g = [...document.querySelectorAll('.tb-group')].find((x) => (x.textContent || '').replace(/\s+/g, '').startsWith('生单'))
  if (!g) return null
  const b = g.querySelector('.tb-main').getBoundingClientRect()
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
})
if (box) await page.mouse.click(box.x, box.y, { label: '打开分批送料' })
await page.waitForTimeout(4500)

const out = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const d = [...document.querySelectorAll('.el-dialog')].find((x) => (x.textContent || '').includes('分批送料'))
  if (!d) return { err: 'no dialog' }
  const ths = [...d.querySelectorAll('.el-table__header th')].map((t) => txt(t))
  const ratio = txt(d.querySelector('.bsd-ratio') || {}).replace(/\s+/g, ' ').slice(0, 40)
  const rows = [...d.querySelectorAll('.el-table__body-wrapper tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => txt(td)))
  const idx = (name) => ths.indexOf(name)
  return {
    title: txt(d.querySelector('.el-dialog__title')),
    ratio,
    hasOccCol: idx('占用数量') >= 0,
    rows: rows.map((r) => ({
      行号: r[1], 物料: r[2], 数量: r[5], 已送: r[7], 剩余: r[9],
      金蝶未入库: r[idx('金蝶未入库')], 占用数量: r[idx('占用数量')],
      可送上限: r[idx('可送上限')], 状态: r[idx('状态')],
    })),
  }
})
console.log(JSON.stringify(out, null, 2))
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) {}
await page.screenshot({ path: 'C:/Users/Lenovo/ego/yj-occ-col-20261212/round-22-nocap.png' })
