// round-13.mjs — 干净重载「生产工单·列表」:设范围 → 列收窄 → 点日期格看编辑框(下标对齐)
const task = await taskSpace(42);
const page = task.page("p1");

try {
  const w = await page.cdp("Browser.getWindowForTarget", {});
  if (w && w.windowId) await task.cdp("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } });
  await page.waitForTimeout(300);
} catch (e) { console.log("restore skip: " + e.message); }

// 硬刷新(document 重载),避免上一轮 SPA 留下的旧页面 DOM 干扰
await page.goto("http://localhost:5173/?t=" + Date.now() + "#/prod/plan/workOrderList", { timeout: 30000 });
await page.waitForTimeout(5000);

const info = () => page.evaluate(() => {
  const root = document.querySelector(".wol-page");
  const heads = [...(root?.querySelectorAll(".el-table__header .dp-head .dp-date") || [])].map((el) => (el.textContent || "").replace(/\s+/g, " ").trim());
  return {
    heads,
    btn: (root?.querySelector(".dp-view")?.textContent || "").replace(/\s+/g, " ").trim(),
    rows: root?.querySelectorAll(".el-table__body tr").length || 0,
  };
});
console.log("① 打开:", JSON.stringify(await info()));

// 打开日期列设置(用当前可见的那个弹窗)
await page.evaluate(() => document.querySelector(".wol-page .dp-view .el-dropdown__caret-button")?.click());
await page.waitForTimeout(500);
await page.evaluate(() => {
  const it = [...document.querySelectorAll(".el-dropdown-menu__item")].filter((el) => (el.textContent || "").trim() === "日期列设置").pop();
  if (it) it.click();
});
await page.waitForTimeout(900);
const visibleOverlay = ".el-overlay-dialog:not([style*='display: none'])";
await page.fill(visibleOverlay + " .dp-set-picker input >> nth=0", "2026-11-25");
await page.keyboard.press("Enter");
await page.waitForTimeout(400);
await page.fill(visibleOverlay + " .dp-set-picker input >> nth=1", "2026-12-04");
await page.keyboard.press("Enter");
await page.waitForTimeout(1000);
console.log("② 范围 11-25~12-04:", JSON.stringify(await info()));
await page.evaluate(() => {
  const btn = [...document.querySelectorAll(".dp-view-dlg .el-dialog__footer button")].filter((b) => (b.textContent || "").trim() === "关闭").pop();
  if (btn) btn.click();
});
await page.waitForTimeout(700);

// 点第一行第一个有文字的日期格
const cell = await page.evaluate(() => {
  const root = document.querySelector(".wol-page");
  const row = root?.querySelector(".el-table__body tr");
  const cells = [...(row?.querySelectorAll("td .dp-plan") || [])];
  const i = cells.findIndex((c) => (c.textContent || "").trim() !== "/");
  return i >= 0 ? { i, text: (cells[i].textContent || "").trim() } : null;
});
console.log("③ 目标格:", JSON.stringify(cell));
if (cell) {
  await page.click(`.wol-page .el-table__body tr:nth-child(1) td .dp-plan >> nth=${cell.i}`, { label: "点日期格" }).catch((e) => console.log("click:", e.message));
  await page.waitForTimeout(900);
  const inputVal = await page.evaluate(() => document.querySelector(".dp-input input")?.value ?? "(没有编辑框)");
  console.log("④ 编辑框预填:", JSON.stringify({ cellText: cell.text, inputVal }));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
}
await page.screenshot({ path: "C:/Users/vigna/ego/day-plan-view-20261204/r-13-range-cell.png" });

// 收尾:恢复默认
await page.evaluate(() => document.querySelector(".wol-page .dp-view .el-dropdown__caret-button")?.click());
await page.waitForTimeout(400);
await page.evaluate(() => {
  const it = [...document.querySelectorAll(".el-dropdown-menu__item")].filter((el) => (el.textContent || "").trim() === "日期列设置").pop();
  if (it) it.click();
});
await page.waitForTimeout(800);
await page.evaluate(() => {
  const btn = [...document.querySelectorAll(".dp-view-dlg .el-dialog__footer button")].filter((b) => (b.textContent || "").trim() === "恢复默认").pop();
  if (btn) btn.click();
});
await page.waitForTimeout(800);
await page.evaluate(() => {
  const btn = [...document.querySelectorAll(".dp-view-dlg .el-dialog__footer button")].filter((b) => (b.textContent || "").trim() === "关闭").pop();
  if (btn) btn.click();
});
await page.waitForTimeout(500);
console.log("⑤ 恢复默认:", JSON.stringify(await info()));
