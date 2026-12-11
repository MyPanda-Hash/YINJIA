// round-05:扫/输工单号 → 选「组装领料」→ 出用料表,读表格内容(验收:用料表可见、半成品不领料、本批生产数量可改)
const task = await taskSpace(21)
const page = task.page('p1')
await page.goto('http://127.0.0.1:8091/#/panelx/list/MOBILE_PICK_CREATE', { timeout: 60000 })
await page.waitForSelector('input[placeholder="扫工单码或输入工单号"]', { state: 'visible' })
await page.fill('css=input[placeholder="扫工单码或输入工单号"]', 'GD-2026-12-0017')
await page.click('css=button:has-text("添加")')
await page.waitForSelector('.pck-item.is-asm', { state: 'visible' })
await page.click('.pck-item.is-asm')
await page.waitForSelector('.mp-sheet-card', { state: 'visible', timeout: 20000 })
await page.waitForTimeout(600)
const sheet = await page.evaluate(() => {
  const card = document.querySelector('.mp-sheet-card')
  if (!card) return null
  const txt = (sel) => (card.querySelector(sel)?.textContent || '').trim()
  const prod = card.querySelector('.mp-sh-prodqty input')
  const rows = [...card.querySelectorAll('.mp-sh-row')].map((r) => ({
    名称: (r.querySelector('.mp-sh-name b')?.textContent || '').trim(),
    编码: (r.querySelectorAll('.mp-sh-name i')[0]?.textContent || '').trim(),
    半成品: r.classList.contains('is-semi'),
    需求: (r.querySelector('.mp-sh-need')?.textContent || '').trim(),
    已领: (r.querySelector('.mp-sh-got')?.textContent || '').trim(),
    本次: (r.querySelector('.mp-sh-qty input')?.value || r.querySelector('.mp-sh-qty')?.textContent || '').trim(),
    有勾选框: !!r.querySelector('.mp-sh-c .el-checkbox'),
  }))
  return {
    抬头: txt('.mp-sh-head'),
    本批生产数量: prod ? prod.value : null,
    行数: rows.length,
    行: rows,
    合计: txt('.mp-sh-total'),
    温馨提示: [...card.querySelectorAll('.mp-hint, .mp-warn')].map((n) => n.textContent.trim()),
    按钮: [...card.querySelectorAll('button')].map((b) => b.textContent.trim()).filter(Boolean),
  }
})
console.log(JSON.stringify(sheet, null, 1))
const shot = await page.screenshot({ path: 'C:/workspace-shots/pick-batch-sheet.png' }).catch(() => null)
console.log({ shot })
