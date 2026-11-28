const task = await taskSpace(1);
const page = task.page("p1");
await page.goto("http://36.140.66.163:8090/#/panelx/list/SALE_OUT");
await page.waitForTimeout(4000);
const ctx = await page.evaluate(() => {
  const els = [...document.querySelectorAll('*')].filter((e) => e.children.length === 0 && (e.textContent || '').trim() === '打印')
  return els.slice(0, 3).map((e) => ({ tag: e.tagName, cls: e.className, parent: e.parentElement ? e.parentElement.outerHTML.slice(0, 260) : '' }))
})
console.log(JSON.stringify(ctx))
try {
  await page.click('text="打印"', { label: "打开打印菜单" })
  await page.waitForTimeout(700)
  const items = await page.evaluate(() => [...document.querySelectorAll('.el-dropdown-menu__item, .el-menu-item, li')].filter((x) => x.offsetParent !== null).map((x) => x.innerText.trim()).filter(Boolean))
  console.log("MENU=" + JSON.stringify([...new Set(items)].slice(0, 20)))
} catch (e) { console.log("CLICK_ERR=" + String(e).slice(0, 200)) }
const shot = await page.screenshot({ path: "D:/workspace/yinjia/tools/archive/_deploy-20261129/round-04-print.png" });
console.log("SHOT=" + shot)
