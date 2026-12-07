// round-12.mjs — 查清 DOM 里有几个页面/几个「日期」控件(多标签残留?),再按页面作用域分别量
const task = await taskSpace(42);
const page = task.page("p1");

try {
  const w = await page.cdp("Browser.getWindowForTarget", {});
  if (w && w.windowId) await task.cdp("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } });
  await page.waitForTimeout(300);
} catch (e) { console.log("restore skip: " + e.message); }

const dump = () => page.evaluate(() => {
  const roots = [...document.querySelectorAll(".wb-page, .wol-page")].map((el) => ({
    cls: el.className,
    visible: el.offsetParent !== null,
    dateCols: el.querySelectorAll(".el-table__header .dp-head .dp-date").length,
    btn: (el.querySelector(".dp-view")?.textContent || "").replace(/\s+/g, " ").trim(),
    hasDpView: !!el.querySelector(".dp-view"),
  }));
  return {
    hash: location.hash,
    tables: [...document.querySelectorAll(".el-table")].length,
    roots,
    dpViews: [...document.querySelectorAll(".dp-view")].map((el) => {
      const r = el.closest(".wb-page, .wol-page");
      return { inRoot: r ? r.className : "(无)", visible: el.offsetParent !== null, text: (el.textContent || "").replace(/\s+/g, " ").trim() };
    }),
    dialogs: [...document.querySelectorAll(".dp-view-dlg")].map((d) => ({ visible: d.offsetParent !== null, inBody: d.parentElement?.className })),
  };
});
console.log(JSON.stringify(await dump(), null, 1));

// 用「生产工单」页里的那个控件设范围(按 .wol-page 作用域)
await page.evaluate(() => document.querySelector(".wol-page .dp-view .el-dropdown__caret-button")?.click());
await page.waitForTimeout(500);
await page.evaluate(() => {
  const it = [...document.querySelectorAll(".el-dropdown-menu__item")].filter((el) => (el.textContent || "").trim() === "日期列设置").pop();
  if (it) it.click();
});
await page.waitForTimeout(800);
const dlgOpen = await page.evaluate(() => [...document.querySelectorAll(".dp-view-dlg")].filter((d) => d.offsetParent !== null).length);
console.log("可见的设置弹窗数:", dlgOpen);
await page.fill(".el-overlay:not([style*='display: none']) .dp-set-picker input >> nth=0", "2026-11-25").catch((e) => console.log("fill a:", e.message));
await page.keyboard.press("Enter");
await page.waitForTimeout(400);
await page.fill(".el-overlay:not([style*='display: none']) .dp-set-picker input >> nth=1", "2026-12-04").catch((e) => console.log("fill b:", e.message));
await page.keyboard.press("Enter");
await page.waitForTimeout(900);
console.log(JSON.stringify(await dump(), null, 1));
await page.screenshot({ path: "C:/Users/vigna/ego/day-plan-view-20261204/r-12-scoped.png" });
