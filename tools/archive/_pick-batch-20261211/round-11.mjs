// round-11:8090(重新打包后的正式实例)→ 用工表(正式库,只读)→ 历史批次规则
const SPACE = 21
const task = await taskSpace(SPACE)
const page = task.page('p1')
await page.cdp('Network.setCacheDisabled', { cacheDisabled: true })
await page.goto('http://127.0.0.1:8090/#/login', { timeout: 60000 })
await page.reload({ timeout: 60000 })
await page.waitForTimeout(2000)
if ((await page.url()).includes('login')) {
  await page.waitForSelector('input[placeholder="请输入登录账号"]', { state: 'visible' })
  await page.fill('css=input[placeholder="请输入登录账号"]', 'admin')
  await page.fill('css=input[placeholder="请输入登录密码"]', '123456')
  await page.click('css=button:has-text("进入系统")')
  await page.waitForFunction(() => !location.hash.includes('login'), undefined, { timeout: 20000 })
}
await page.goto('http://127.0.0.1:8090/#/panelx/list/MOBILE_PICK_CREATE', { timeout: 60000 })
await page.waitForSelector('input[placeholder="扫工单码或输入工单号"]', { state: 'visible' })
await page.fill('css=input[placeholder="扫工单码或输入工单号"]', 'GD-2026-10-0229')
await page.click('css=button:has-text("添加")')
await page.waitForSelector('.pck-item.is-asm', { state: 'visible' })
await page.click('.pck-item.is-asm')
await page.waitForSelector('.mp-sheet-card', { state: 'visible', timeout: 20000 })
await page.waitForTimeout(600)
const st = await page.evaluate(() => {
  const card = document.querySelector('.mp-sheet-card')
  return {
    抬头: card.querySelector('.mp-sh-head')?.textContent.replace(/\s+/g, ' ').trim(),
    本批生产数量: card.querySelector('.mp-sh-prodqty input')?.value,
    批次卡: [...card.querySelectorAll('.mp-sh-batch')].map((n) => n.textContent.replace(/\s+/g, ' ').trim()),
    提示: [...card.querySelectorAll('.mp-warn, .mp-hint, .mp-sec-note')].map((n) => n.textContent.replace(/\s+/g, ' ').trim()),
    合计: card.querySelector('.mp-sh-total')?.textContent.replace(/\s+/g, ' ').trim(),
    行数: card.querySelectorAll('.mp-sh-row').length,
  }
})
console.log(JSON.stringify(st, null, 1))
const shot = await page.screenshot({ path: 'C:/workspace-shots/8090-pick-sheet.png' })
console.log({ shot, url: await page.url() })
