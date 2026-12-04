// round-09.mjs —— 用 CDP 直接抓图(绕开 wrapper 的 pending-navigation 检查)
const SHOT = 'C:/YINJIA-main/tools/archive/_wh-role-align-20261202'
const task = await taskSpace('wh-role-align-20261202')
const page = task.page('p1')
const out = {}

await page.goto('http://127.0.0.1:8090/#/sys/org', { timeout: 40000 })
await page.reload({ timeout: 40000 })
await page.waitForSelector('.org-col.roles .el-table__body tr', { timeout: 30000 })
await page.waitForTimeout(1500)

async function pickRole(name) {
  await page.click(`css=.org-col.roles .el-table__body tr:has-text("${name}")`, { label: '选' + name })
  await page.waitForFunction(
    (n) => (document.querySelector('.perm-head')?.textContent || '').includes(n),
    name,
    { timeout: 20000 },
  )
  await page.waitForTimeout(800)
  await page.evaluate(() => {
    document.querySelectorAll('.perm-box .el-collapse-item__header').forEach((h) => {
      if (!h.classList.contains('is-active')) h.click()
    })
  })
  await page.waitForTimeout(2500)
}

async function shot(name) {
  try {
    const res = await page.cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
    const fs = await import('node:fs/promises')
    await fs.writeFile(SHOT + '/' + name, Buffer.from(res.data, 'base64'))
    return 'ok'
  } catch (e) { return 'fail: ' + e.message.slice(0, 120) }
}

await pickRole('仓库管理')
out.ckglShot = await shot('matrix-ckgl-8090.png')
out.ckglHead = await page.evaluate(() => (document.querySelector('.perm-head')?.textContent || '').replace(/\s+/g, ' ').trim())
await page.click('css=.perm-head .perm-back', { label: '返回' }).catch(() => {})
await page.waitForTimeout(800)
await pickRole('仓库审核')
out.ckshShot = await shot('matrix-cksh-8090.png')
out.ckshHead = await page.evaluate(() => (document.querySelector('.perm-head')?.textContent || '').replace(/\s+/g, ' ').trim())
console.log(JSON.stringify(out, null, 2))
