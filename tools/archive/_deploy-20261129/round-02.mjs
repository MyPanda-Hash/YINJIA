const task = await taskSpace(1);
const page = task.page("p1");
await page.goto("http://36.140.66.163:8090/#/panelx/list/QC_TC_IN");
await page.waitForTimeout(4500);
const qc = await page.evaluate(() => {
  const rows = document.querySelectorAll('.el-table__body tbody tr').length
  const err = [...document.querySelectorAll('.el-message--error, .el-alert')].map((x) => x.innerText.trim())
  return { title: document.title, rows, err }
})
console.log("QC_TC_IN=" + JSON.stringify(qc))
const shot1 = await page.screenshot({ path: "D:/workspace/yinjia/tools/archive/_deploy-20261129/round-02-qc-tc-in.png" });
console.log("SHOT1=" + shot1)

await page.goto("http://36.140.66.163:8090/#/panelx/list/SALE_OUT");
await page.waitForTimeout(4000);
const btns = await page.evaluate(() => [...document.querySelectorAll('button')].map((b) => b.innerText.trim()).filter(Boolean))
const hasPrint = btns.some((t) => t.includes('打印'))
console.log("HAS_PRINT=" + hasPrint)
if (hasPrint) {
  try {
    await page.click('css=.el-dropdown:has-text("打印") .el-dropdown__caret-button', { label: "打开打印菜单" })
    await page.waitForTimeout(600)
    const items = await page.evaluate(() => [...document.querySelectorAll('.el-dropdown-menu__item')].filter((x) => x.offsetParent !== null).map((x) => x.innerText.trim()))
    console.log("PRINT_ITEMS=" + JSON.stringify([...new Set(items)]))
  } catch (e) { console.log("PRINT_MENU_ERR=" + String(e).slice(0, 160)) }
}
await page.keyboard.press("Escape")
const shot2 = await page.screenshot({ path: "D:/workspace/yinjia/tools/archive/_deploy-20261129/round-02-print-menu.png" });
console.log("SHOT2=" + shot2)
