// round-09.mjs — 列设置里关「日排产日期列」⇒ 日期列整组消失、新控件给提示;验完勾回来(共享设置恢复)
const task = await taskSpace(42);
const page = task.page("p1");

try {
  const w = await page.cdp("Browser.getWindowForTarget", {});
  if (w && w.windowId) await task.cdp("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } });
  await page.waitForTimeout(300);
} catch (e) { console.log("restore skip: " + e.message); }

const state = () => page.evaluate(() => {
  const heads = [...document.querySelectorAll(".el-table__header .dp-head .dp-date")];
  const btn = document.querySelector(".dp-view");
  const dlg = document.querySelector(".dp-view-dlg");
  return {
    dateCols: heads.length,
    btn: btn ? (btn.textContent || "").replace(/\s+/g, " ").trim() : "(无按钮)",
    dlgOpen: !!dlg && dlg.offsetParent !== null,
    dlgWarn: dlg ? [...dlg.querySelectorAll(".dp-set-warn")].map((el) => (el.textContent || "").trim()) : [],
  };
});
const openColDialog = async () => {
  await page.evaluate(() => {
    const b = [...document.querySelectorAll(".wb-head button")].find((x) => (x.textContent || "").trim() === "列设置");
    if (b) b.click();
  });
  await page.waitForTimeout(1000);
};
/** 点「日排产日期列」那一行的勾选框;返回点之前是否勾着 */
const togglePseudo = () => page.evaluate(() => {
  const row = [...document.querySelectorAll(".csd-item")].find((el) => (el.querySelector(".csd-label")?.textContent || "").trim() === "日排产日期列");
  if (!row) return "未找到伪列行";
  const input = row.querySelector(".el-checkbox input[type=checkbox]") || row.querySelector("input[type=checkbox]");
  if (!input) return "未找到勾选框";
  const before = !!input.checked;
  (row.querySelector(".el-checkbox") || input).click();
  return { before };
});
const saveColDialog = async () => {
  await page.evaluate(() => {
    const dlg = [...document.querySelectorAll(".el-dialog")].find((d) => d.classList.contains("csd-dialog"));
    const b = [...(dlg?.querySelectorAll(".el-dialog__footer button") || [])].find((x) => (x.textContent || "").trim() === "保存");
    if (b) b.click();
  });
  await page.waitForTimeout(1600);
};
const closeDateDialog = async () => {
  await page.evaluate(() => {
    const dlg = document.querySelector(".dp-view-dlg");
    const b = [...(dlg?.querySelectorAll(".el-dialog__footer button") || [])].find((x) => (x.textContent || "").trim() === "关闭");
    if (b) b.click();
  });
  await page.waitForTimeout(500);
};
const openDateDialog = async () => {
  await page.evaluate(() => document.querySelector(".dp-view .el-dropdown__caret-button")?.click());
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    const it = [...document.querySelectorAll(".el-dropdown-menu__item")].find((el) => (el.textContent || "").trim() === "日期列设置");
    if (it) it.click();
  });
  await page.waitForTimeout(800);
};

await page.goto("http://localhost:5173/#/prod/plan/workOrderBoard", { timeout: 30000 });
await page.waitForTimeout(4500);
await page.evaluate(() => {
  const el = [...document.querySelectorAll(".wb-line")].find((x) => ((x.querySelector(".wb-line-name")?.textContent || "").replace(/\s+/g, " ").trim()).startsWith("装箱1(老厂)"));
  if (el) el.click();
});
await page.waitForTimeout(1600);
console.log("① 起点:", JSON.stringify(await state()));

await openColDialog();
console.log("② 列设置弹窗打开,点伪列:", JSON.stringify(await togglePseudo()));
await saveColDialog();
console.log("③ 伪列关掉后:", JSON.stringify(await state()));
await page.screenshot({ path: "C:/Users/vigna/ego/day-plan-view-20261204/r-09-a-coloff.png" });

await openDateDialog();
console.log("④ 新控件弹窗提示:", JSON.stringify(await state()));
await page.screenshot({ path: "C:/Users/vigna/ego/day-plan-view-20261204/r-09-b-warn.png" });
await closeDateDialog();

// 恢复:把伪列勾回来并保存
await openColDialog();
console.log("⑤ 重新勾回伪列:", JSON.stringify(await togglePseudo()));
await saveColDialog();
console.log("⑥ 恢复后:", JSON.stringify(await state()));
await page.screenshot({ path: "C:/Users/vigna/ego/day-plan-view-20261204/r-09-c-restored.png" });
