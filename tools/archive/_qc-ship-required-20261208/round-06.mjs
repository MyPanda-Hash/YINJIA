const task = await taskSpace(32)
const page = task.page('p1')

async function clickVisibleOption(text, label) {
  const pt = await page.evaluate((t) => {
    const items = [...document.querySelectorAll('.el-select-dropdown__item')]
      .filter((el) => el.offsetParent !== null && (el.textContent || '').trim() === t)
    if (!items.length) return null
    const el = items[items.length - 1]
    const r = el.getBoundingClientRect()
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, count: items.length }
  }, text)
  if (!pt) throw new Error('visible option not found: ' + text)
  await page.mouse.click(pt.x, pt.y, { label })
  await page.waitForTimeout(400)
  return pt
}

// 1) 关掉「还有 4 项必填未填写」弹窗
await page.click('button:has-text("去填写")', { label: '关闭必填提示' })
await page.waitForTimeout(500)

// 2) 检验结论 = 合格
await page.click('.qr-foot-table tbody tr:nth-child(1) td:nth-child(4) .el-select', { label: '打开检验结论' })
await page.waitForTimeout(400)
await clickVisibleOption('合格', '选择合格结论')

// 3) 处理意见 = 合格
await page.click('.qr-foot-table tbody tr:nth-child(2) td:nth-child(4) .el-select', { label: '打开处理意见' })
await page.waitForTimeout(400)
await clickVisibleOption('合格', '选择处理意见')

// 4) 两行「本批结果判断」= 合格
for (const i of [1, 2]) {
  await page.click(`.qr-grid tbody tr:nth-child(${i}) td.c-result .el-select`, { label: `打开第${i}行结果判断` })
  await page.waitForTimeout(400)
  await clickVisibleOption('合格', `选择第${i}行合格`)
}

const before = await page.evaluate(() => ({
  foot: [...document.querySelectorAll('.qr-foot-table tbody tr')].map((tr) => (tr.innerText || '').replace(/\s+/g, ' ').trim()),
  results: [...document.querySelectorAll('.qr-grid tbody td.c-result')].map((td) => (td.innerText || '').replace(/\s+/g, ' ').trim()),
  dialog: !!document.querySelector('.el-message-box'),
}))
console.log(JSON.stringify({ before }, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/qc-ship-required-20261208/filled.png' })
