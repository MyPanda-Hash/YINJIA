// round-05: 清理探针造出的空草稿(新增未保存 → 直接离页没触发前端撤回,库里可能留一张空单)
const OUT = 'D:/workspace/yinjia/_scratch/ego-qc-rec-print-20261203'
const task = await taskSpace('qc-insp-rec-print-20261203')
const page = task.page('p1')
await page.goto('http://localhost:5173/#/panelx/list/QC_INSP_REC', { timeout: 60000 })
await page.waitForTimeout(4500)

const before = await page.evaluate(() => ({
  side: (document.querySelector('.approval-side')?.innerText || '').replace(/\s+/g, ' ').slice(0, 120),
  count: (document.querySelector('.approval-side')?.innerText || '').match(/第\s*\d+\s*\/\s*(\d+)/)?.[1] || '',
  docNo: (document.querySelector('.qr-doclink')?.textContent || '').trim(),
  item: (document.querySelector('.qr-table tbody td.c-item')?.innerText || '').trim(),
  std: (document.querySelector('.qr-table tbody td.c-std')?.innerText || '').trim().slice(0, 20),
  draft: [...document.querySelectorAll('.approval-side .as-side-btn')].some((el) => (el.textContent || '').trim() === '保存'),
}))
console.log('BEFORE', JSON.stringify(before))

// 走左栏「单据选择」:直接看第 1 张是不是我们造的空草稿
if (before.draft) {
  const opened = await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.approval-side .as-side-btn')].find((el) => (el.textContent || '').trim() === '删除')
    if (!btn) return false
    btn.click()
    return true
  })
  console.log('click delete', opened)
  await page.waitForTimeout(1200)
  const confirmed = await page.evaluate(() => {
    const box = document.querySelector('.el-message-box')
    if (!box) return false
    const ok = [...box.querySelectorAll('button')].find((b) => /确定|删除|确认/.test((b.textContent || '').trim()))
    if (ok) { ok.click(); return true }
    return false
  })
  console.log('confirm', confirmed)
  await page.waitForTimeout(3000)
  const msg = await page.evaluate(() => (document.querySelector('.el-message')?.textContent || '').trim())
  console.log('msg', msg)
  await page.waitForTimeout(2000)
  const after = await page.evaluate(() => ({
    side: (document.querySelector('.approval-side')?.innerText || '').replace(/\s+/g, ' ').slice(0, 120),
    count: (document.querySelector('.approval-side')?.innerText || '').match(/第\s*\d+\s*\/\s*(\d+)/)?.[1] || '',
  }))
  console.log('AFTER', JSON.stringify(after))
}

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(400)
} catch (e) { console.log('restore skip: ' + e.message) }
await page.screenshot({ path: OUT + '/round-05-cleanup.png', fullPage: true })
await task.finish({ keep: [] })
