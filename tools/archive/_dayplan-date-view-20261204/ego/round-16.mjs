// round-16.mjs — 同账号跨页面实例同步:在工单排产隐藏,切到生产工单列表应也是隐藏;再恢复
const task = await taskSpace(42);
const page = task.page("p1");

try {
  const w = await page.cdp("Browser.getWindowForTarget", {});
  if (w && w.windowId) await task.cdp("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } });
  await page.waitForTimeout(300);
} catch (e) { console.log("restore skip: " + e.message); }

const read = (rootSel) => page.evaluate((sel) => {
  const root = document.querySelector(sel);
  return {
    visible: !!root && root.offsetParent !== null,
    heads: [...(root?.querySelectorAll(".el-table__header .dp-head .dp-date") || [])].length,
    btn: (root?.querySelector(".dp-view")?.textContent || "").replace(/\s+/g, " ").trim(),
  };
}, rootSel);

// ① 工单排产:选线并隐藏
await page.goto("http://localhost:5173/?t=" + Date.now() + "#/prod/plan/workOrderBoard", { timeout: 30000 });
await page.waitForTimeout(5000);
await page.evaluate(() => {
  const el = [...document.querySelectorAll(".wb-line")].find((x) => ((x.querySelector(".wb-line-name")?.textContent || "").replace(/\s+/g, " ").trim()).startsWith("装箱1(老厂)"));
  if (el) el.click();
});
await page.waitForTimeout(1600);
console.log("① 工单排产 默认:", JSON.stringify(await read(".wb-page")));
await page.evaluate(() => document.querySelector(".wb-page .dp-view .el-button:not(.el-dropdown__caret-button)")?.click());
await page.waitForTimeout(700);
console.log("② 工单排产 隐藏:", JSON.stringify(await read(".wb-page")));

// ③ 切到生产工单·列表(同一 SPA 会话) ⇒ 应同样是隐藏
await page.goto("http://localhost:5173/#/prod/plan/workOrderList", { timeout: 30000 });
await page.waitForTimeout(4000);
console.log("③ 列表页(应为 0/N):", JSON.stringify(await read(".wol-page")));
await page.screenshot({ path: "C:/Users/vigna/ego/day-plan-view-20261204/r-16-sync.png" });

// ④ 在列表页点一下恢复,再切回工单排产 ⇒ 也该恢复
await page.evaluate(() => document.querySelector(".wol-page .dp-view .el-button:not(.el-dropdown__caret-button)")?.click());
await page.waitForTimeout(700);
console.log("④ 列表页 恢复:", JSON.stringify(await read(".wol-page")));
await page.goto("http://localhost:5173/#/prod/plan/workOrderBoard", { timeout: 30000 });
await page.waitForTimeout(3000);
console.log("⑤ 回到工单排产:", JSON.stringify(await read(".wb-page")));

const prefs = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith("yj.dayPlanView")).map((k) => [k, localStorage.getItem(k)])));
console.log("本机偏好:", JSON.stringify(prefs));
