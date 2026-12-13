// round-09:禁用缓存硬刷(拿新包)→ 用料表 → 改本批 20 → 核对文案与「本次跟随默认」
const task = await taskSpace(21)
const page = task.page('p1')
await page.cdp('Network.setCacheDisabled', { cacheDisabled: true })
await page.goto('http://127.0.0.1:8091/?v=' + Date.now() + '#/panelx/list/MOBILE_PICK_CREATE', { timeout: 60000 })
await page.reload({ timeout: 60000 })
await page.waitForTimeout(2500)
if ((await page.url()).includes('login')) {
  await page.waitForSelector('input[placeholder="请输入登录账号"]', { state: 'visible' })
  await page.fill('css=input[placeholder="请输入登录账号"]', 'admin')
  await page.fill('css=input[placeholder="请输入登录密码"]', '123456')
  await page.click('css=button:has-text("进入系统")')
  await page.waitForFunction(() => !location.hash.includes('login'), undefined, { timeout: 20000 })
  await page.goto('http://127.0.0.1:8091/#/panelx/list/MOBILE_PICK_CREATE', { timeout: 60000 })
  await page.waitForTimeout(2000)
}
await page.waitForSelector('input[placeholder="扫工单码或输入工单号"]', { state: 'visible' })
await page.fill('css=input[placeholder="扫工单码或输入工单号"]', 'GD-2026-12-0017')
await page.click('css=button:has-text("添加")')
await page.waitForSelector('.pck-item.is-asm', { state: 'visible' })
await page.click('.pck-item.is-asm')
await page.waitForSelector('.mp-sheet-card', { state: 'visible', timeout: 20000 })
await page.waitForTimeout(500)
console.log({ 批次行: await page.evaluate(() => [...document.querySelectorAll('.mp-sh-batch')].map((n) => n.textContent.replace(/\s+/g, ' ').trim())) })
const before = await page.evaluate(() => [...document.querySelectorAll('.mp-sh-row')].map((r) => ({
  编码: (r.querySelectorAll('.mp-sh-name i')[0]?.textContent || '').trim(),
  需求: (r.querySelector('.mp-sh-need')?.textContent || '').trim(),
  本次: (r.querySelector('.mp-sh-qty input')?.value || '—').trim(),
})))
console.log({ 改前: before })
await page.evaluate(() => {
  const el = document.querySelector('.mp-sh-prodqty input')
  el.value = '20'
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
  el.blur()
})
await page.waitForTimeout(800)
const after = await page.evaluate(() => ({
  合计: document.querySelector('.mp-sh-total')?.textContent.trim(),
  行: [...document.querySelectorAll('.mp-sh-row')].map((r) => ({
    编码: (r.querySelectorAll('.mp-sh-name i')[0]?.textContent || '').trim(),
    需求: (r.querySelector('.mp-sh-need')?.textContent || '').trim(),
    本次: (r.querySelector('.mp-sh-qty input')?.value || '—').trim(),
  })),
}))
console.log(JSON.stringify(after, null, 1))
const shot = await page.screenshot({ path: 'C:/workspace-shots/pick-batch-qb20b.png' })
console.log({ shot })
