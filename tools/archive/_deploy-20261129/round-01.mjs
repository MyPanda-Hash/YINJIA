const task = await taskSpace("验收 20261129 生产部署");
const page = task.page("p1");
await page.goto("http://36.140.66.163:8090/#/login");
await page.fill('css=input[placeholder="请输入登录账号"]', "admin");
await page.fill('css=input[placeholder="请输入登录密码"]', "123456");
await page.click('loc=role:button[name="进入系统"]');
await page.waitForURL((u) => !String(u).includes("/login"), { timeout: 20000 });
await page.waitForTimeout(2000);
await page.goto("http://36.140.66.163:8090/#/panelx/list/SALE_OUT");
await page.waitForTimeout(5000);
const info = await page.evaluate(() => {
  const ths = [...document.querySelectorAll('.el-table th')].map((x) => x.innerText.trim()).filter(Boolean)
  const rows = document.querySelectorAll('.el-table__body tbody tr').length
  const err = [...document.querySelectorAll('.el-message--error, .el-alert')].map((x) => x.innerText.trim())
  const pager = document.querySelector('.el-pagination__total')?.innerText?.trim() || ''
  return { title: document.title, rows, total: pager, headers: [...new Set(ths)].slice(0, 24), err }
})
console.log({ taskSpaceId: task.spaceId, page: page.label, url: await page.url() })
console.log("SALE_OUT=" + JSON.stringify(info))
const shot = await page.screenshot({ path: "D:/workspace/yinjia/tools/archive/_deploy-20261129/round-01-sale-out.png" });
console.log("SHOT=" + shot)
