// round-04.mjs — 日期列设置弹窗:默认查看天数改成 40(32 列全出)、再设日期范围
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
    dialogOpen: !!dlg && dlg.offsetParent !== null,
    dialogText: dlg ? (dlg.textContent || "").replace(/\s+/g, " ").trim().slice(0, 300) : "",
  };
});

// ① 打开 caret 菜单 → 「日期列设置」
await page.evaluate(() => document.querySelector(".dp-view .el-dropdown__caret-button")?.click());
await page.waitForTimeout(500);
const menu = await page.evaluate(() => [...document.querySelectorAll(".el-dropdown-menu__item")].map((el) => (el.textContent || "").trim()));
console.log("菜单项:", JSON.stringify(menu));
await page.evaluate(() => {
  const it = [...document.querySelectorAll(".el-dropdown-menu__item")].find((el) => (el.textContent || "").includes("日期列设置"));
  if (it) it.click();
});
await page.waitForTimeout(800);
console.log("① 弹窗打开:", JSON.stringify(await state()));
await page.screenshot({ path: "C:/Users/vigna/ego/day-plan-view-20261204/r-04-a-dialog.png" });

// ② 默认查看天数改成 40 ⇒ 32 列全出(列数 ≤ 天数按原来显示全部)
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
await setDays(40);
console.log("② 天数=40:", JSON.stringify(await state()));

// ③ 天数改回 15
await setDays(15);
console.log("③ 天数=15:", JSON.stringify(await state()));

// ④ 设日期范围 12-20 ~ 12-28(键盘输入 daterange)
await page.click(".dp-set-picker input", { label: "打开日期范围输入" }).catch((e) => console.log("click start input:", e.message));
await page.waitForTimeout(400);
await page.fill(".dp-set-picker input", "2026-12-20").catch((e) => console.log("fill start:", e.message));
await page.keyboard.press("Enter");
await page.waitForTimeout(500);
const rangeInputs = await page.evaluate(() => [...document.querySelectorAll(".dp-set-picker input")].map((i) => i.value));
console.log("范围输入框值:", JSON.stringify(rangeInputs));
if (rangeInputs.length > 1 && !rangeInputs[1]) {
  await page.fill(".dp-set-picker input >> nth=1", "2026-12-28").catch((e) => console.log("fill end:", e.message));
  await page.keyboard.press("Enter");
  await page.waitForTimeout(700);
}
console.log("④ 范围后:", JSON.stringify(await state()));
await page.screenshot({ path: "C:/Users/vigna/ego/day-plan-view-20261204/r-04-b-range.png" });

const prefs = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith("yj.dayPlanView")).map((k) => [k, localStorage.getItem(k)])));
console.log("本机偏好:", JSON.stringify(prefs));
