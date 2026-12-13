// round-06:改本批生产数量 → 行内需求本地重算;取消勾一行、改一行数量;生成本批领料单
const task = await taskSpace(21)
const page = task.page('p1')
await page.waitForSelector('.mp-sheet-card', { state: 'visible' })

// ① 本批生产数量 100 → 20(el-input-number 的真实 input)
const prod = await page.evaluate(() => {
  const el = document.querySelector('.mp-sh-prodqty input')
  return el ? { value: el.value, cls: el.className } : null
})
console.log({ 改前: prod })
await page.evaluate(() => {
  const el = document.querySelector('.mp-sh-prodqty input')
  el.value = '20'
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
  el.blur()
})
await page.waitForTimeout(700)
const afterQb = await page.evaluate(() => {
  const card = document.querySelector('.mp-sheet-card')
  return {
    生产数量: card.querySelector('.mp-sh-prodqty input').value,
    需求: [...card.querySelectorAll('.mp-sh-row')].map((r) => ({
      编码: (r.querySelectorAll('.mp-sh-name i')[0]?.textContent || '').trim(),
      需求: (r.querySelector('.mp-sh-need')?.textContent || '').trim(),
      本次: (r.querySelector('.mp-sh-qty input')?.value || '').trim(),
    })),
    合计: card.querySelector('.mp-sh-total')?.textContent.trim(),
  }
})
console.log(JSON.stringify(afterQb))

// ② 取消勾第 2 行(端盖 YJ-SX-005-2)
await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.mp-sh-row')]
  const target = rows.find((r) => (r.querySelectorAll('.mp-sh-name i')[0]?.textContent || '').includes('YJ-SX-005-2'))
  target.querySelector('.mp-sh-c .el-checkbox').click()
})
await page.waitForTimeout(400)

// ③ 第 1 行「本次」改成 5
await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.mp-sh-row')]
  const target = rows.find((r) => (r.querySelectorAll('.mp-sh-name i')[0]?.textContent || '').includes('YJ-SX-005-1'))
  const input = target.querySelector('.mp-sh-qty input')
  input.value = '5'
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
  input.blur()
})
await page.waitForTimeout(500)
const state2 = await page.evaluate(() => {
  const card = document.querySelector('.mp-sheet-card')
  return {
    合计: card.querySelector('.mp-sh-total')?.textContent.trim(),
    行: [...card.querySelectorAll('.mp-sh-row')].map((r) => ({
      编码: (r.querySelectorAll('.mp-sh-name i')[0]?.textContent || '').trim(),
      勾: !!r.querySelector('.mp-sh-c .el-checkbox.is-checked'),
      本次: (r.querySelector('.mp-sh-qty input')?.value || '').trim(),
    })),
  }
})
console.log(JSON.stringify(state2, null, 1))
const shot = await page.screenshot({ path: 'C:/workspace-shots/pick-batch-sheet-edited.png' })
console.log({ shot })
