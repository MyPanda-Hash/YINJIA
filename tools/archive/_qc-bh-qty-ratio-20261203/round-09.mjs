// round-09: 打包版 8090 冒烟 —— 纸面「不合格品比例」是派生格(无 input),比例随两格实时算
const task = await taskSpace('qc-bh-qty-ratio-20261203')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/QC_BHC', { timeout: 30000 })
await page.waitForTimeout(4500)
try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
const info = await page.evaluate(() => {
  const cell = (lb) => {
    const p = [...document.querySelectorAll('.as-table .q-pair')]
      .find((n) => (n.querySelector('.q-label')?.textContent || '').trim() === lb)
    return {
      text: (p?.querySelector('.q-value')?.textContent || '').trim(),
      hasInput: !!p?.querySelector('input'),
      isCalc: !!p?.querySelector('.q-calc'),
    }
  }
  return {
    hash: location.hash,
    title: document.title,
    hasLogin: !!document.querySelector('input[placeholder*="账号"]'),
    ratio: cell('不合格品比例'),
    ng: cell('不合格品数量'),
    prod: cell('生产量'),
    entry: [...document.querySelectorAll('script[src]')].map((s) => s.src).filter((s) => s.includes('/assets/index-')),
  }
})
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/qc-bh-qty-ratio-20261203/round-09-8090-smoke.png' })
