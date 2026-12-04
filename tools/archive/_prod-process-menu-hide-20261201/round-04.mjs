// 2026-12-01 生产过程菜单隐藏 —— round-04:验证「只摘菜单入口」⇒ 隐藏面板的老地址仍可直达
const task = await taskSpace('hide-prod-process-20261201')
const page = task.page('p1')
const routes = ['#/panelx/list/DAY_REPORT', '#/panelx/list/PROD_ABN']
const out = []
for (const r of routes) {
  await page.goto('http://127.0.0.1:8090/' + r, { timeout: 60000 })
  await page.waitForTimeout(6000)
  out.push(await page.evaluate(() => ({
    hash: location.hash,
    rows: document.querySelectorAll('.el-table__row').length,
    title: (document.querySelector('.page-title, .el-page-header__content, h2')?.innerText || '').trim().slice(0, 40),
    failed: performance.getEntriesByType('resource')
      .filter((e) => e.responseStatus && e.responseStatus >= 400).map((e) => e.name),
  })))
}
console.log(JSON.stringify(out, null, 2))
await task.finish({ keep: [] })
