// round-07:（重启后）重进开单工作台 → 用料表 → 只勾 2 行、本批 20 → 生成本批领料单 → 看结果
const task = await taskSpace(21)
const page = task.page('p1')
await page.goto('http://127.0.0.1:8091/#/panelx/list/MOBILE_PICK_CREATE', { timeout: 60000 })
await page.waitForSelector('input[placeholder="扫工单码或输入工单号"]', { state: 'visible' })
await page.fill('css=input[placeholder="扫工单码或输入工单号"]', 'GD-2026-12-0017')
await page.click('css=button:has-text("添加")')
await page.waitForSelector('.pck-item.is-asm', { state: 'visible' })
await page.click('.pck-item.is-asm')
await page.waitForSelector('.mp-sheet-card', { state: 'visible', timeout: 20000 })
await page.waitForTimeout(500)

// 半成品行需求应为「0」（只显示不领料）
const semi = await page.evaluate(() => {
  const r = [...document.querySelectorAll('.mp-sh-row')].find((x) => x.classList.contains('is-semi'))
  return r ? { 编码: (r.querySelectorAll('.mp-sh-name i')[0]?.textContent || '').trim(), 需求: r.querySelector('.mp-sh-need')?.textContent.trim(), 本次: r.querySelector('.mp-sh-qty')?.textContent.trim() } : null
})
console.log({ 半成品行: semi })

// 本批生产数量 20
await page.evaluate(() => {
  const el = document.querySelector('.mp-sh-prodqty input')
  el.value = '20'
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
  el.blur()
})
await page.waitForTimeout(600)
// 只留 YJ-SX-005-1(5)与 YJ-SX-005-2(20)勾着:其余取消勾
await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.mp-sh-row')]
  for (const r of rows) {
    const code = (r.querySelectorAll('.mp-sh-name i')[0]?.textContent || '').trim()
    const keep = code === 'YJ-SX-005-1' || code === 'YJ-SX-005-2'
    if (!keep && !r.classList.contains('is-semi')) {
      const cb = r.querySelector('.mp-sh-c .el-checkbox')
      if (cb && cb.classList.contains('is-checked')) cb.click()
    }
  }
})
await page.waitForTimeout(500)
const before = await page.evaluate(() => ({
  合计: document.querySelector('.mp-sh-total')?.textContent.trim(),
  行: [...document.querySelectorAll('.mp-sh-row')].map((r) => ({
    编码: (r.querySelectorAll('.mp-sh-name i')[0]?.textContent || '').trim(),
    勾: !!r.querySelector('.mp-sh-c .el-checkbox.is-checked'),
    本次: (r.querySelector('.mp-sh-qty input')?.value || '').trim(),
  })),
}))
console.log(JSON.stringify(before))
const shot1 = await page.screenshot({ path: 'C:/workspace-shots/pick-batch-before-gen.png' })
await page.click('css=button:has-text("生成本批领料单")')
await page.waitForTimeout(3000)
const after = await page.evaluate(() => ({
  顶部提示: [...document.querySelectorAll('.mp-ok, .mp-err')].map((n) => n.textContent.trim()),
  结果区: [...document.querySelectorAll('.mp-res')].map((n) => n.textContent.replace(/\s+/g, ' ').trim()),
  用料表还在: !!document.querySelector('.mp-sheet-card'),
}))
console.log(JSON.stringify(after, null, 1))
const shot2 = await page.screenshot({ path: 'C:/workspace-shots/pick-batch-after-gen.png' })
console.log({ shot1, shot2 })
