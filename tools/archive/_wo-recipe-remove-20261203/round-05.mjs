const task = await taskSpace('wol-recipe-remove-20261203')
const page = task.page('p1')
await page.goto('http://127.0.0.1:8090/#/sys/org', { timeout: 40000 })
await page.waitForTimeout(5000)

// 点「普通用户」角色行打开权限矩阵
await page.evaluate(() => {
  const tr = [...document.querySelectorAll('tr')].find((r) => (r.innerText || '').includes('普通用户'))
  if (tr) {
    const cell = tr.querySelector('td')
    if (cell) cell.click()
  }
})
await page.waitForTimeout(3000)

try {
  const w = await page.cdp('Browser.getWindowForTarget', {})
  if (w && w.windowId) await task.cdp('Browser.setWindowBounds', { windowId: w.windowId, bounds: { windowState: 'normal' } })
  await page.waitForTimeout(500)
} catch (e) { console.log('restore skip: ' + e.message) }

const info = await page.evaluate(() => {
  const text = document.body.innerText || ''
  const lines = text.split('\n').map((s) => s.trim()).filter(Boolean)
  const hasRecipe = text.includes('获取混料配方')
  // 找「生产工单」所在行:优先 table tr
  const tr = [...document.querySelectorAll('tr')].find((r) => {
    const t = (r.innerText || '').replace(/\s+/g, ' ').trim()
    return t.includes('生产工单') && t.includes('导出')
  })
  return {
    hash: location.hash,
    hasRecipe,
    recipeLines: lines.filter((s) => s.includes('获取混料配方')).slice(0, 3),
    woRow: tr ? (tr.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 300) : null,
    headers: [...document.querySelectorAll('th')].map((h) => (h.innerText || '').replace(/\s+/g, ' ').trim()).filter((s) => s && s.length < 12).slice(0, 40),
  }
})
console.log(JSON.stringify(info, null, 2))
await page.screenshot({ path: 'C:/Users/vigna/ego/wol-recipe-remove-20261203/round-05-org-matrix.png', fullPage: false })
console.log('screenshot saved')
await task.finish({ keep: [] })
