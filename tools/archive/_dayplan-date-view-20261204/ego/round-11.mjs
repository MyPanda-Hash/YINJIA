// round-11.mjs — 调试:生产工单·列表里设日期范围的每一步状态(输入框/偏好/列头)
const task = await taskSpace(42);
const page = task.page("p1");

try {
  const w = await page.cdp("Browser.getWindowForTarget", {});
  if (w && w.windowId) await task.cdp("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } });
  await page.waitForTimeout(300);
} catch (e) { console.log("restore skip: " + e.message); }

const snap = (tag) => page.evaluate((t) => ({
  tag: t,
  heads: [...document.querySelectorAll(".el-table__header .dp-head .dp-date")].map((el) => (el.textContent || "").replace(/\s+/g, " ").trim()),
  btn: (document.querySelector(".dp-view")?.textContent || "").replace(/\s+/g, " ").trim(),
  dlgOpen: !!document.querySelector(".dp-view-dlg")?.offsetParent,
  inputs: [...document.querySelectorAll(".dp-set-picker input")].map((i) => i.value),
  prefs: Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith("yj.dayPlanView")).map((k) => [k, localStorage.getItem(k)])),
  panes: [...document.querySelectorAll(".dp-set-picker")].length,
  dayInputs: [...document.querySelectorAll(".dp-set-days input")].map((i) => i.value),
}), tag);

await page.goto("http://localhost:5173/#/prod/plan/workOrderList", { timeout: 30000 });
await page.waitForTimeout(4500);
console.log(JSON.stringify(await snap("打开页面")));

await page.evaluate(() => document.querySelector(".dp-view .el-dropdown__caret-button")?.click());
await page.waitForTimeout(500);
const menu = await page.evaluate(() => [...document.querySelectorAll(".el-dropdown-menu__item")].map((el) => (el.textContent || "").trim()).filter((t) => t.includes("日期")));
console.log("菜单:", JSON.stringify(menu));
await page.evaluate(() => {
  const it = [...document.querySelectorAll(".el-dropdown-menu__item")].find((el) => (el.textContent || "").trim() === "日期列设置");
  if (it) it.click();
});
await page.waitForTimeout(900);
console.log(JSON.stringify(await snap("弹窗打开")));

await page.fill(".dp-set-picker input >> nth=0", "2026-11-25");
await page.waitForTimeout(300);
console.log(JSON.stringify(await snap("填开始")));
await page.keyboard.press("Enter");
await page.waitForTimeout(600);
console.log(JSON.stringify(await snap("Enter 开始")));
await page.fill(".dp-set-picker input >> nth=1", "2026-12-04");
await page.waitForTimeout(300);
console.log(JSON.stringify(await snap("填结束")));
await page.keyboard.press("Enter");
await page.waitForTimeout(900);
console.log(JSON.stringify(await snap("Enter 结束")));

// 关弹窗再看一遍
await page.evaluate(() => {
  const dlg = document.querySelector(".dp-view-dlg");
  const b = [...(dlg?.querySelectorAll(".el-dialog__footer button") || [])].find((x) => (x.textContent || "").trim() === "关闭");
  if (b) b.click();
});
await page.waitForTimeout(600);
console.log(JSON.stringify(await snap("关闭弹窗")));
