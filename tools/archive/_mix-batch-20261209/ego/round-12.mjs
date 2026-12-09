// round-12:配料批次号复用规则 —— 第1锅(B1) → 第2锅(同批次,应沿用同号) → 第3锅(换批次,应新号)
const task = await taskSpace('mix-batch-20261209')
const page = await task.newPage()
const out = {}
await page.goto('http://localhost:5173/#/panelx/list/MOBILE_MIX_SCAN/doc?wo=GD-2026-12-0017&line=1', { timeout: 30000 })
await page.waitForTimeout(3000)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(300)
} catch (e) { console.log('restore skip: ' + e.message) }

async function setInput(ph, val) {
  await page.evaluate(([p, v]) => {
    const el = [...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes(p))
    if (!el) return
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }, [ph, val])
}

async function confirmRows(rows) {
  return page.evaluate(async (rs) => {
    const token = localStorage.getItem('mes_token')
    const res = []
    for (const row of rs) {
      const r = await fetch('/api/px/mix/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: token ? `Bearer ${token}` : '' },
        body: JSON.stringify({ 工单号: 'GD-2026-12-0017', 工单行号: 1, 工单行id: 5232, ...row }),
      })
      res.push((await r.text()).slice(0, 120))
    }
    return res
  }, rows)
}

async function submitBatch() {
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').includes('提交本锅') && !x.disabled)
    if (b) b.click()
  })
  await page.waitForTimeout(1000)
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('.el-message-box button')].find((x) => (x.textContent || '').includes('确定提交'))
    if (b) b.click()
  })
  await page.waitForTimeout(3200)
  return page.evaluate(() => ({
    done: ([...document.querySelectorAll('.mp-batch-done')][0] || {}).innerText || '',
    speed: ([...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('转速')) || {}).value || '',
    moisture: ([...document.querySelectorAll('input')].find((i) => (i.placeholder || '').includes('8.5%')) || {}).value || '',
    b1: [...document.querySelectorAll('.mp-batch-info b')].map((b) => (b.textContent || '').trim()),
  }))
}

// 先填转速/水分(验证下一锅沿用)
await setInput('转速', '1200')
await setInput('8.5%', '8.5%')
await page.waitForTimeout(300)

// 第 1 锅:批次 B-...-01 三个
out.batch1Confirm = await confirmRows([
  { 物料编号: 'A-32-26', 物料名称: '载银颗粒碳', 物料批次: 'B-A32-2601', 实际用量: 5.02 },
  { 物料编号: 'AGC-2040', 物料名称: '颗粒载银炭', 物料批次: 'B-AGC-0901', 实际用量: 3.01 },
  { 物料编号: 'A-57-01', 物料名称: '压电抑菌陶瓷球', 物料批次: 'B-A57-1201', 实际用量: 2.0 },
])
await page.reload({ timeout: 30000 })
await page.waitForTimeout(2500)
await setInput('转速', '1200')
await setInput('8.5%', '8.5%')
out.batch1 = await submitBatch()

// 第 2 锅:物料批次完全一样 → 应沿用 2026120901
out.batch2Confirm = await confirmRows([
  { 物料编号: 'A-32-26', 物料名称: '载银颗粒碳', 物料批次: 'B-A32-2601', 实际用量: 5.0 },
  { 物料编号: 'AGC-2040', 物料名称: '颗粒载银炭', 物料批次: 'B-AGC-0901', 实际用量: 3.0 },
  { 物料编号: 'A-57-01', 物料名称: '压电抑菌陶瓷球', 物料批次: 'B-A57-1201', 实际用量: 2.0 },
])
await page.reload({ timeout: 30000 })
await page.waitForTimeout(2500)
await setInput('转速', '1200')
await setInput('8.5%', '8.5%')
out.batch2 = await submitBatch()

// 第 3 锅:换 A-32-26 的批次 → 应取新号 2026120902
out.batch3Confirm = await confirmRows([
  { 物料编号: 'A-32-26', 物料名称: '载银颗粒碳', 物料批次: 'B-A32-2602', 实际用量: 0.3 },
  { 物料编号: 'AGC-2040', 物料名称: '颗粒载银炭', 物料批次: 'B-AGC-0901', 实际用量: 0.18 },
  { 物料编号: 'A-57-01', 物料名称: '压电抑菌陶瓷球', 物料批次: 'B-A57-1201', 实际用量: 0.12 },
])
await page.reload({ timeout: 30000 })
await page.waitForTimeout(2500)
await setInput('转速', '1200')
await setInput('8.5%', '8.5%')
out.batch3 = await submitBatch()

console.log(JSON.stringify(out, null, 2))
await page.screenshot({ path: 'D:/workspace/yinjia/_scratch/ego-mix-batch-20261209/round-12.png', fullPage: true })
await task.finish({ keep: [] })
