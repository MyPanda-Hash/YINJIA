// round-05.mjs — 「查看日期」范围:12-20 ~ 12-28 只显示范围内;清空范围恢复按默认天数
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
  const warn = dlg ? [...dlg.querySelectorAll(".dp-set-warn")].map((el) => (el.textContent || "").trim()) : [];
  return {
    dateCols: heads.length,
    first: heads[0] || "",
    last: heads[heads.length - 1] || "",
    btn: btn ? (btn.textContent || "").replace(/\s+/g, " ").trim() : "(无按钮)",
    dialogOpen: !!dlg && dlg.offsetParent !== null,
    warn,
    inputs: [...document.querySelectorAll(".dp-set-picker input")].map((i) => i.value),
  };
});

// 弹窗没开就重新打开
if (!(await state()).dialogOpen) {
  await page.evaluate(() => document.querySelector(".dp-view .el-dropdown__caret-button")?.click());
  await page.waitForTimeout(400);
  await page.evaluate(() => {
    const it = [...document.querySelectorAll(".el-dropdown-menu__item")].find((el) => (el.textContent || "").trim() === "日期列设置");
    if (it) it.click();
  });
  await page.waitForTimeout(700);
}

// 键盘输入 daterange:开始 12-20、结束 12-28
await page.fill(".dp-set-picker input >> nth=0", "2026-12-20");
await page.keyboard.press("Enter");
await page.waitForTimeout(500);
await page.fill(".dp-set-picker input >> nth=1", "2026-12-28");
await page.keyboard.press("Enter");
await page.waitForTimeout(900);
console.log("① 范围 12-20~12-28:", JSON.stringify(await state()));
await page.screenshot({ path: "C:/Users/vigna/ego/day-plan-view-20261204/r-05-a-range.png" });

// ② 范围内没有日期列:改成 2027-06-01 ~ 2027-06-30
await page.fill(".dp-set-picker input >> nth=0", "2027-06-01");
await page.keyboard.press("Enter");
await page.waitForTimeout(400);
await page.fill(".dp-set-picker input >> nth=1", "2027-06-30");
await page.keyboard.press("Enter");
await page.waitForTimeout(900);
console.log("② 空档范围:", JSON.stringify(await state()));
await page.screenshot({ path: "C:/Users/vigna/ego/day-plan-view-20261204/r-05-b-empty-range.png" });

// ③ 清空范围(点 picker 的清空图标)⇒ 恢复按默认天数
await page.evaluate(() => {
  const dlg = document.querySelector(".dp-view-dlg");
  const clear = dlg?.querySelector(".el-range__close-icon");
  if (clear) clear.dispatchEvent(new MouseEvent("click", { bubbles: true }));
});
await page.waitForTimeout(900);
console.log("③ 清空范围:", JSON.stringify(await state()));

const prefs = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith("yj.dayPlanView")).map((k) => [k, localStorage.getItem(k)])));
console.log("本机偏好:", JSON.stringify(prefs));
