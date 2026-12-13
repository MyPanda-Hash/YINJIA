// round-08:（新包）登录测试库 → 用料表 → 改本批 20（默认本次跟随）→ 生成 → 核对文案「第1批」
const task = await taskSpace(21)
const page = task.page('p1')
await page.goto('http://127.0.0.1:8091/#/login', { timeout: 60000 })
await page.waitForSelector('input[placeholder="请输入登录账号"]', { state: 'visible' })
await page.fill('css=input[placeholder="请输入登录账号"]', 'admin')
await page.fill('css=input[placeholder="请输入登录密码"]', '123456')
await page.click('css=button:has-text("进入系统")')
await page.waitForFunction(() => !location.hash.includes('login'), undefined, { timeout: 20000 })
await page.goto('http://127.0.0.1:8091/#/panelx/list/MOBILE_PICK_CREATE', { timeout: 60000 })
await page.waitForSelector('input[placeholder="扫工单码或输入工单号"]', { state: 'visible' })
await page.fill('css=input[placeholder="扫工单码或输入工单号"]', 'GD-2026-12-0017')
await page.click('css=button:has-text("添加")')
await page.waitForSelector('.pck-item.is-asm', { state: 'visible' })
await page.click('.pck-item.is-asm')
await page.waitForSelector('.mp-sheet-card', { state: 'visible', timeout: 20000 })
await page.waitForTimeout(500)
// 本批生产数量 100 → 20
await page.evaluate(() => {
  const el = document.querySelector('.mp-sh-prodqty input')
  el.value = '20'
  el.dispatchEvent(new Event('input', { bubbles: true }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
  el.blur()
})
await page.waitForTimeout(700)
const st = await page.evaluate(() => ({
  批次: (document.querySelector('.mp-sh-head') || {}).textContent.replace(/\s+/g, ' ').trim(),
  合计: document.querySelector('.mp-sh-total')?.textContent.trim(),
  行: [...document.querySelectorAll('.mp-sh-row')].map((r) => ({
    编码: (r.querySelectorAll('.mp-sh-name i')[0]?.textContent || '').trim(),
    需求: (r.querySelector('.mp-sh-need')?.textContent || '').trim(),
    本次: (r.querySelector('.mp-sh-qty input')?.value || '—').trim(),
  })),
}))
console.log(JSON.stringify(st, null, 1))
// 只勾前两行
await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.mp-sh-row')]
  for (const r of rows) {
    const code = (r.querySelectorAll('.mp-sh-name i')[0]?.textContent || '').trim()
    const keep = code === 'YJ-SX-005-1' || code === 'YJ-SX-005-2'
    const cb = r.querySelector('.mp-sh-c .el-checkbox')
    if (!keep && cb && cb.classList.contains('is-checked')) cb.click()
  }
})
await page.waitForTimeout(500)
console.log({ 合计2: (await page.evaluate(() => document.querySelector('.mp-sh-total')?.textContent.trim())) })
const shot = await page.screenshot({ path: 'C:/workspace-shots/pick-batch-qb20.png' })
console.log({ shot })
