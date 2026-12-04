// round-06.mjs — 本机偏好持久化:隐藏 + 天数 20 → 刷新后仍在;再恢复默认
const task = await taskSpace(42);
const page = task.page("p1");

try {
  const w = await page.cdp("Browser.getWindowForTarget", {});
  if (w && w.windowId) await task.cdp("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } });
  await page.waitForTimeout(300);
} catch (e) { console.log("restore skip: " + e.message); }

const state = () => page.evaluate(() => {
  const heads = [...document.querySelectorAll(".el-table__header .dp-head .dp-date")].map((el) => (el.textContent || "").replace(/\s+/g, " ").trim());
  const btn = document.querySelector(".dp-view");
  const dlg = document.querySelector(".dp-view-dlg");
  return {
    dateCols: heads.length,
    first: heads[0] || "",
    last: heads[heads.length - 1] || "",
    btn: btn ? (btn.textContent || "").replace(/\s+/g, " ").trim() : "(无按钮)",
    btnOff: !!document.querySelector(".dp-view-dd.is-off"),
    daysInput: dlg ? (dlg.querySelector(".dp-set-days input")?.value ?? "") : "",
    warn: dlg ? [...dlg.querySelectorAll(".dp-set-warn")].map((el) => (el.textContent || "").trim()) : [],
  };
});
const clickLine = async (name) => {
  await page.evaluate((n) => {
    const el = [...document.querySelectorAll(".wb-line")].find((x) => ((x.querySelector(".wb-line-name")?.textContent || "").replace(/\s+/g, " ").trim()).startsWith(n));
    if (el) el.click();
  }, name);
  await page.waitForTimeout(1500);
};
const openDialog = async () => {
  await page.evaluate(() => document.querySelector(".dp-view .el-dropdown__caret-button")?.click());
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    const it = [...document.querySelectorAll(".el-dropdown-menu__item")].find((el) => (el.textContent || "").trim() === "日期列设置");
    if (it) it.click();
  });
  await page.waitForTimeout(700);
};
const closeDialog = async () => {
  await page.evaluate(() => {
    const dlg = document.querySelector(".dp-view-dlg");
    const btn = [...(dlg?.querySelectorAll(".el-dialog__footer button") || [])].find((b) => (b.textContent || "").trim() === "关闭");
    if (btn) btn.click();
  });
  await page.waitForTimeout(500);
};
const setDays = async (v) => {
  await page.evaluate((val) => {
    const el = document.querySelector(".dp-set-days input");
    if (!el) return;
    const s = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    s.call(el, String(val));
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new Event("blur", { bubbles: true }));
  }, v);
  await page.waitForTimeout(900);
};

await clickLine("装箱1(老厂)");
await page.evaluate(() => document.querySelector(".dp-view .el-button:not(.el-dropdown__caret-button)")?.click());
await page.waitForTimeout(600);
await openDialog();
await setDays(20);
console.log("① 隐藏 + 天数 20:", JSON.stringify(await state()));
await closeDialog();

// 刷新页面(同一 tab),重新点这条线 ⇒ 偏好应仍在
await page.reload();
await page.waitForTimeout(4500);
await clickLine("装箱1(老厂)");
console.log("② 刷新后:", JSON.stringify(await state()));
await page.screenshot({ path: "C:/Users/vigna/ego/day-plan-view-20261204/r-06-persist.png" });

// 恢复默认(显示 + 15 天),别把现场留着被藏
await openDialog();
await page.evaluate(() => {
  const dlg = document.querySelector(".dp-view-dlg");
  const btn = [...(dlg?.querySelectorAll(".el-dialog__footer button") || [])].find((b) => (b.textContent || "").trim() === "恢复默认");
  if (btn) btn.click();
});
await page.waitForTimeout(900);
await closeDialog();
console.log("③ 恢复默认:", JSON.stringify(await state()));
const prefs = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith("yj.dayPlanView")).map((k) => [k, localStorage.getItem(k)])));
console.log("本机偏好:", JSON.stringify(prefs));
