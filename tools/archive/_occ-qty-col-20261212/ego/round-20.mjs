const task = await taskSpace('yj-occ-col-20261212')
const page = task.page('p1')
const txt = (s) => String(s || '').replace(/\s+/g, ' ').trim()

// 用 ?docNo= 深链直接打开目标订单(与我实现里跳转用的是同一口径)
await page.goto('http://36.140.66.163:8090/?_r=' + Date.now() + '#/panelx/list/PU_ORDER?docNo=YJ-20261111-06', { timeout: 90000 })
await page.waitForTimeout(10000)

const cur = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const rail = document.querySelector('.doc-select-rail')
  const active = rail ? [...rail.querySelectorAll('tr')].find((r) => r.classList.contains('active')) : null
  return { hash: location.hash, activeRow: active ? txt(active).slice(0, 60) : '(无)' }
})
console.log('cur=' + JSON.stringify(cur))

// 打开生单窗
const box = await page.evaluate(() => {
  const g = [...document.querySelectorAll('.tb-group')].find((x) => (x.textContent || '').replace(/\s+/g, '').startsWith('生单'))
  if (!g) return null
  const b = g.querySelector('.tb-main').getBoundingClientRect()
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
})
if (box) await page.mouse.click(box.x, box.y, { label: '打开分批送料' })
await page.waitForTimeout(4500)

// 找一行占用单据里含 PI- 的
const target = await page.evaluate(() => {
  const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
  const d = [...document.querySelectorAll('.el-dialog')].find((x) => (x.textContent || '').includes('分批送料'))
  if (!d) return { err: 'no dialog' }
  const trs = [...d.querySelectorAll('.el-table__body-wrapper tbody tr')]
  const occTags = [...d.querySelectorAll('.el-table__body-wrapper tbody tr .bsd-occ, .el-tag')].map((t) => t.getAttribute('title') || '')
  return { title: txt(d.querySelector('.el-dialog__title')), rowCount: trs.length, tips: occTags.slice(0, 12) }
})
console.log('dlg=' + JSON.stringify(target, null, 2))

// 优先挑悬浮提示里含 PI- 的行
const rowIdx = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.el-dialog .el-table__body-wrapper tbody tr')]
  for (let i = 0; i < rows.length; i++) {
    const sp = rows[i].querySelector('.bsd-occ')
    const tip = sp ? (sp.getAttribute('title') || '') : ''
    if (/PI-/.test(tip)) return i + 1
  }
  return 0
})
console.log('rowIdx=' + rowIdx)

if (rowIdx) {
  await page.dblclick('loc=css:.el-dialog .el-table__body-wrapper tbody tr:nth-child(' + rowIdx + ') td:nth-child(3)', { label: '双击含 PI 占用的行' })
  await page.waitForTimeout(2500)
  const occ = await page.evaluate(() => {
    const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
    const d = [...document.querySelectorAll('.el-dialog')].find((x) => txt(x.querySelector('.el-dialog__title')) === '占用单据')
    return d ? { sub: txt(d.querySelector('.odd-sub')), items: [...d.querySelectorAll('.odd-item')].map((i) => txt(i)) } : null
  })
  console.log('occ=' + JSON.stringify(occ))

  // 点第一个 PI 单号
  await page.evaluate(() => {
    const d = [...document.querySelectorAll('.el-dialog')].find((x) => (x.querySelector('.el-dialog__title') || {}).textContent && x.querySelector('.el-dialog__title').textContent.trim() === '占用单据')
    if (!d) return
    const btn = [...d.querySelectorAll('.odd-no')].find((b) => /PI-/.test(b.textContent || ''))
    if (btn) btn.click()
  })
  await page.waitForTimeout(9000)

  const after = await page.evaluate(() => {
    const txt = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim()
    const rail = document.querySelector('.doc-select-rail')
    const active = rail ? [...rail.querySelectorAll('tr')].find((r) => r.classList.contains('active')) : null
    const visible = [...document.querySelectorAll('.el-dialog')].filter((d) => {
      const b = d.getBoundingClientRect()
      return b.width > 0 && b.height > 0
    })
    return { hash: location.hash, activeRow: active ? txt(active).slice(0, 70) : '(无)', openDialogs: visible.map((d) => txt(d.querySelector('.el-dialog__title'))) }
  })
  console.log('after=' + JSON.stringify(after, null, 2))
}

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) {}
await page.screenshot({ path: 'C:/Users/Lenovo/ego/yj-occ-col-20261212/round-20-pi-jump.png' })
