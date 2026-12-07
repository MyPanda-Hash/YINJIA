// round-07.mjs — 生产工单·列表:同一个「日期」控件在,隐藏/恢复都生效
const task = await taskSpace(42);
const page = task.page("p1");

try {
  const w = await page.cdp("Browser.getWindowForTarget", {});
  if (w && w.windowId) await task.cdp("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } });
  await page.waitForTimeout(300);
} catch (e) { console.log("restore skip: " + e.message); }

await page.goto("http://localhost:5173/#/prod/plan/workOrderList", { timeout: 30000 });
await page.waitForTimeout(4500);

const state = () => page.evaluate(() => {
  const heads = [...document.querySelectorAll(".el-table__header .dp-head .dp-date")].map((el) => (el.textContent || "").replace(/\s+/g, " ").trim());
  const btn = document.querySelector(".dp-view");
  return {
    hash: location.hash,
    rows: document.querySelectorAll(".el-table__body tr").length,
    dateCols: heads.length,
    first: heads[0] || "",
    last: heads[heads.length - 1] || "",
    btn: btn ? (btn.textContent || "").replace(/\s+/g, " ").trim() : "(无按钮)",
    btnOff: !!document.querySelector(".dp-view-dd.is-off"),
  };
});
console.log("① 打开生产工单·列表:", JSON.stringify(await state()));
await page.screenshot({ path: "C:/Users/vigna/ego/day-plan-view-20261204/r-07-a-list.png" });

await page.evaluate(() => document.querySelector(".dp-view .el-button:not(.el-dropdown__caret-button)")?.click());
await page.waitForTimeout(700);
console.log("② 隐藏:", JSON.stringify(await state()));
await page.screenshot({ path: "C:/Users/vigna/ego/day-plan-view-20261204/r-07-b-list-hidden.png" });

await page.evaluate(() => document.querySelector(".dp-view .el-button:not(.el-dropdown__caret-button)")?.click());
await page.waitForTimeout(700);
console.log("③ 恢复:", JSON.stringify(await state()));
