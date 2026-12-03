// round-12: 打包版 8090 最终复测(既有草稿只填不存):比例单行、数量校验提示
const task = await taskSpace('qc-bh-qty-ratio-20261203')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/panelx/list/QC_BHC', { timeout: 30000 })
await page.reload({ timeout: 30000 })
await page.waitForTimeout(4500)
await page.click('text="BHC-2026-11-0005"', { label: '选既有草稿(只填不存)' })
await page.waitForTimeout(2500)

async function fillCell(label, value) {
  const box = await page.evaluate((lb) => {
    const p = [...document.querySelectorAll('.as-table .q-pair')]
      .find((n) => (n.querySelector('.q-label')?.textContent || '').trim() === lb)
    const input = p?.querySelector('input, textarea')
    if (!input) return null
    const r = input.getBoundingClientRect()
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
  }, label)
  if (!box) throw new Error('找不到格子:' + label)
  await page.mouse.click(box.x, box.y, { label: '点进' + label })
  await page.waitForTimeout(150)
  await page.keyboard.press('ControlOrMeta+A')
  await page.keyboard.type(String(value))
  await page.keyboard.press('Tab')
  await page.waitForTimeout(400)
}

await fillCell('生产量', 1000)
await fillCell('不合格品数量', 125)
const okOne = await page.evaluate(() => {
  const p = [...document.querySelectorAll('.as-table .q-pair')]
    .find((n) => (n.querySelector('.q-label')?.textContent || '').trim() === '不合格品比例')
  const el = p.querySelector('.q-calc')
  return { text: el.textContent.trim(), clientW: el.clientWidth, scrollW: el.scrollWidth, clientH: el.clientHeight }
})
console.log('8090 合规:', JSON.stringify(okOne))
await page.screenshot({ path: 'C:/Users/vigna/ego/qc-bh-qty-ratio-20261203/round-12-8090-final.png' })

await fillCell('不合格品数量', 2000)
const blocked = await page.evaluate(() => ({
  bad: !!document.querySelector('.as-table .q-cell-bad'),
  messages: [...document.querySelectorAll('.el-message')].map((m) => m.textContent.trim()),
  ratio: ([...document.querySelectorAll('.as-table .q-pair')]
    .find((n) => (n.querySelector('.q-label')?.textContent || '').trim() === '不合格品比例')
    ?.querySelector('.q-calc')?.textContent || '').trim(),
}))
console.log('8090 超限:', JSON.stringify(blocked, null, 2))
await page.reload({ timeout: 30000 })   // 不保存:刷新丢弃改动
await page.waitForTimeout(1500)
console.log('已刷新(未保存)')
