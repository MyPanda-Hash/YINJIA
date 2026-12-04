// round-15.mjs — 切回中文,截最终效果(默认 15/32 + 弹窗 + 隐藏态)
const task = await taskSpace(42);
const page = task.page("p1");

try {
  const w = await page.cdp("Browser.getWindowForTarget", {});
  if (w && w.windowId) await task.cdp("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } });
  await page.waitForTimeout(300);
} catch (e) { console.log("restore skip: " + e.message); }

const lang = () => page.evaluate(() => [...document.querySelectorAll("button")].map((b) => (b.textContent || "").trim()).filter((t) => t === "EN" || t === "中").join(","));
console.log("当前语言按钮:", await lang());

// 切回简体中文:点语言按钮 → 选「简体中文」
await page.evaluate(() => {
  const b = [...document.querySelectorAll("button")].find((x) => ["EN", "中"].includes((x.textContent || "").trim()));
  if (b) b.click();
});
await page.waitForTimeout(600);
await page.evaluate(() => {
  const it = [...document.querySelectorAll(".el-dropdown-menu__item")].find((el) => (el.textContent || "").trim() === "简体中文");
  if (it) it.click();
});
await page.waitForTimeout(2500);
console.log("切回后语言按钮:", await lang());

// 重新进页面 → 选装箱1(老厂) → 截默认态 + 弹窗
await page.goto("http://localhost:5173/?t=" + Date.now() + "#/prod/plan/workOrderBoard", { timeout: 30000 });
await page.waitForTimeout(5000);
await page.evaluate(() => {
  const el = [...document.querySelectorAll(".wb-line")].find((x) => ((x.querySelector(".wb-line-name")?.textContent || "").replace(/\s+/g, " ").trim()).startsWith("装箱1(老厂)"));
  if (el) el.click();
});
await page.waitForTimeout(1600);
const now = await page.evaluate(() => ({
  btn: (document.querySelector(".wb-page .dp-view")?.textContent || "").replace(/\s+/g, " ").trim(),
  heads: [...document.querySelectorAll(".wb-page .el-table__header .dp-head .dp-date")].map((el) => (el.textContent || "").replace(/\s+/g, " ").trim()),
}));
console.log("默认态:", JSON.stringify(now));
await page.screenshot({ path: "C:/Users/vigna/ego/day-plan-view-20261204/r-15-a-default.png" });

await page.evaluate(() => document.querySelector(".wb-page .dp-view .el-dropdown__caret-button")?.click());
await page.waitForTimeout(500);
await page.evaluate(() => {
  const it = [...document.querySelectorAll(".el-dropdown-menu__item")].filter((el) => (el.textContent || "").trim() === "日期列设置").pop();
  if (it) it.click();
});
await page.waitForTimeout(900);
await page.screenshot({ path: "C:/Users/vigna/ego/day-plan-view-20261204/r-15-b-dialog.png" });
await page.evaluate(() => {
  const d = [...document.querySelectorAll(".dp-view-dlg")].filter((x) => x.offsetParent !== null).pop();
  const b = [...(d?.querySelectorAll(".el-dialog__footer button") || [])].find((x) => (x.textContent || "").trim() === "关闭");
  if (b) b.click();
});
await page.waitForTimeout(600);
