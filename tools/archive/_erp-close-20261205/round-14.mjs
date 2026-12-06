/**
 * 第 14 轮:点工具栏「生单」→ 看打开的是哪个对话框(合单选单 / 批量生单),并截图。
 */
const task = await taskSpace("生单带入金蝶行关闭状态-截图");
const page = task.page("p1");

await page.click("loc=role:button[name='生单']", { label: "打开生单" }).catch(async () => {
  await page.click("text=生单");
});
await page.waitForTimeout(3000);

const st = await page.evaluate(() => {
  const dlg = [...document.querySelectorAll(".el-dialog, .el-drawer")]
    .filter((d) => (d.innerText || "").trim().length > 20);
  return dlg.map((d) => ({
    title: d.querySelector(".el-dialog__title, .el-drawer__title, .el-dialog__header")?.innerText?.trim() ?? "",
    text: (d.innerText || "").replace(/\s+/g, " ").slice(0, 300),
    tableRows: d.querySelectorAll(".el-table__row").length,
  }));
});
console.log(JSON.stringify(st, null, 2));

const fs = await import("node:fs/promises");
const tmp = await page.screenshot();
await fs.copyFile(tmp, "D:/YINJIA-main/_scratch/ego-erpclose-20261205/shot-generate-03.png");
console.log("saved shot-generate-03.png");
