// round-08.mjs — 「列设置」里关掉「日排产日期列」时,新控件不装作生效(给提示);验完恢复
const task = await taskSpace(42);
const page = task.page("p1");

try {
  const w = await page.cdp("Browser.getWindowForTarget", {});
  if (w && w.windowId) await task.cdp("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } });
  await page.waitForTimeout(300);
} catch (e) { console.log("restore skip: " + e.message); }

await page.goto("http://localhost:5173/#/prod/plan/workOrderBoard", { timeout: 30000 });
await page.waitForTimeout(4500);
await page.evaluate(() => {
  const el = [...document.querySelectorAll(".wb-line")].find((x) => ((x.querySelector(".wb-line-name")?.textContent || "").replace(/\s+/g, " ").trim()).startsWith("装箱1(老厂)"));
  if (el) el.click();
});
await page.waitForTimeout(1600);

const state = () => page.evaluate(() => {
  const heads = [...document.querySelectorAll(".el-table__header .dp-head .dp-date")];
  const btn = document.querySelector(".dp-view");
  const dlg = document.querySelector(".dp-view-dlg");
  const colDlg = [...document.querySelectorAll(".el-dialog")].find((d) => (d.textContent || "").includes("列设置") || (d.textContent || "").includes("列显示"));
  return {
    dateCols: heads.length,
    btn: btn ? (btn.textContent || "").replace(/\s+/g, " ").trim() : "(无按钮)",
    dlgWarn: dlg ? [...dlg.querySelectorAll(".dp-set-warn")].map((el) => (el.textContent || "").trim()) : [],
    colDialogOpen: !!colDlg && colDlg.offsetParent !== null,
  };
});
const openColDialog = async () => {
  await page.evaluate(() => {
    const b = [...document.querySelectorAll(".wb-head button")].find((x) => (x.textContent || "").trim() === "列设置");
    if (b) b.click();
  });
  await page.waitForTimeout(900);
};
const togglePseudo = async () => {
  return page.evaluate(() => {
    // 列设置弹窗里找到「日排产日期列」那一行,点它的复选框
    const dlg = [...document.querySelectorAll(".el-dialog__wrapper, .el-overlay")].map((o) => o.querySelector(".el-dialog")).find(Boolean);
    const rows = [...(dlg?.querySelectorAll("li, .cs-row, .el-checkbox") || [])];
    const target = rows.find((el) => (el.textContent || "").replace(/\s+/g, " ").trim() === "日排产日期列")
      || rows.find((el) => (el.textContent || "").includes("日排产日期列"));
    if (!target) return "(未找到伪列行)";
    const box = target.querySelector("input[type=checkbox]") || target.closest("label")?.querySelector("input[type=checkbox]");
    if (!box) return "(未找到复选框)";
    box.click();
    return "clicked:" + box.checked;
  });
};
const saveColDialog = async () => {
  await page.evaluate(() => {
    const dlg = [...document.querySelectorAll(".el-dialog")].find((d) => (d.textContent || "").includes("日排产日期列"));
    const b = [...(dlg?.querySelectorAll("button") || [])].find((x) => (x.textContent || "").trim() === "保存");
    if (b) b.click();
  });
  await page.waitForTimeout(1400);
};

await openColDialog();
console.log("① 列设置弹窗:", JSON.stringify(await state()), await togglePseudo());
await saveColDialog();
console.log("② 关闭伪列后:", JSON.stringify(await state()));
await page.screenshot({ path: "C:/Users/vigna/ego/day-plan-view-20261204/r-08-a-colhidden.png" });

// 打开日期列设置看提示
await page.evaluate(() => document.querySelector(".dp-view .el-dropdown__caret-button")?.click());
await page.waitForTimeout(400);
await page.evaluate(() => {
  const it = [...document.querySelectorAll(".el-dropdown-menu__item")].find((el) => (el.textContent || "").trim() === "日期列设置");
  if (it) it.click();
});
await page.waitForTimeout(800);
console.log("③ 设置弹窗提示:", JSON.stringify(await state()));
await page.screenshot({ path: "C:/Users/vigna/ego/day-plan-view-20261204/r-08-b-warn.png" });

// 关弹窗,把伪列勾回来并保存(恢复现场)
await page.evaluate(() => {
  const dlg = document.querySelector(".dp-view-dlg");
  const b = [...(dlg?.querySelectorAll(".el-dialog__footer button") || [])].find((x) => (x.textContent || "").trim() === "关闭");
  if (b) b.click();
});
await page.waitForTimeout(500);
await openColDialog();
console.log("④ 再开列设置:", await togglePseudo());
await saveColDialog();
console.log("⑤ 恢复后:", JSON.stringify(await state()));
await page.screenshot({ path: "C:/Users/vigna/ego/day-plan-view-20261204/r-08-c-restored.png" });
