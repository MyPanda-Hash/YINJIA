// round-03.mjs — 装箱1(老厂,32 个日期列):按钮显示 15/32;点一下隐藏、再点恢复
const task = await taskSpace(42);
const page = task.page("p1");

try {
  const w = await page.cdp("Browser.getWindowForTarget", {});
  if (w && w.windowId) await task.cdp("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } });
  await page.waitForTimeout(300);
} catch (e) { console.log("restore skip: " + e.message); }

const clickLine = async (name) => {
  await page.evaluate((n) => {
    const el = [...document.querySelectorAll(".wb-line")].find((x) => ((x.querySelector(".wb-line-name")?.textContent || "").replace(/\s+/g, " ").trim()).startsWith(n));
    if (el) el.click();
  }, name);
  await page.waitForTimeout(1500);
};
const clickDateBtn = async () => {
  await page.evaluate(() => {
    const b = document.querySelector(".dp-view .el-button:not(.el-dropdown__caret-button)");
    if (b) b.click();
  });
  await page.waitForTimeout(700);
};
const state = () => page.evaluate(() => {
  const heads = [...document.querySelectorAll(".el-table__header .dp-head .dp-date")].map((el) => (el.textContent || "").replace(/\s+/g, " ").trim());
  const btn = document.querySelector(".dp-view");
  const headers = [...document.querySelectorAll(".el-table__header th")].map((th) => (th.textContent || "").replace(/\s+/g, " ").trim()).filter(Boolean);
  return {
    blockTitle: (document.querySelector(".wb-block-title")?.textContent || "").replace(/\s+/g, " ").trim(),
    dateCols: heads.length,
    first: heads[0] || "",
    last: heads[heads.length - 1] || "",
    btn: btn ? (btn.textContent || "").replace(/\s+/g, " ").trim() : "(无按钮)",
    btnOff: !!document.querySelector(".dp-view.is-off"),
    hasPlanDateCol: headers.some((h) => h.startsWith("排产日期")),
    hasUnshipped: headers.some((h) => h.startsWith("未交量")),
  };
});

await clickLine("装箱1(老厂)");
console.log("① 默认(15/32):", JSON.stringify(await state()));
await page.screenshot({ path: "C:/Users/vigna/ego/day-plan-view-20261204/r-03-a-default.png" });

await clickDateBtn();
console.log("② 点一下隐藏:", JSON.stringify(await state()));
await page.screenshot({ path: "C:/Users/vigna/ego/day-plan-view-20261204/r-03-b-hidden.png" });

await clickDateBtn();
console.log("③ 再点恢复:", JSON.stringify(await state()));
await page.screenshot({ path: "C:/Users/vigna/ego/day-plan-view-20261204/r-03-c-restored.png" });

const prefs = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith("yj.dayPlanView")).map((k) => [k, localStorage.getItem(k)])));
console.log("本机偏好:", JSON.stringify(prefs));
