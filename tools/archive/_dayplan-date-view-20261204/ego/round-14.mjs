// round-14.mjs — 英文界面下的新控件文案;并截一张最终弹窗图
const task = await taskSpace(42);
const page = task.page("p1");

try {
  const w = await page.cdp("Browser.getWindowForTarget", {});
  if (w && w.windowId) await task.cdp("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } });
  await page.waitForTimeout(300);
} catch (e) { console.log("restore skip: " + e.message); }

await page.goto("http://localhost:5173/?t=" + Date.now() + "#/prod/plan/workOrderBoard", { timeout: 30000 });
await page.waitForTimeout(5000);
await page.evaluate(() => {
  const el = [...document.querySelectorAll(".wb-line")].find((x) => ((x.querySelector(".wb-line-name")?.textContent || "").replace(/\s+/g, " ").trim()).startsWith("装箱1(老厂)"));
  if (el) el.click();
});
await page.waitForTimeout(1600);

// 切英文(顶栏语言下拉)
await page.evaluate(() => {
  const btn = [...document.querySelectorAll("header button, .el-dropdown button, button")].find((b) => (b.textContent || "").trim() === "中");
  if (btn) btn.click();
});
await page.waitForTimeout(600);
await page.evaluate(() => {
  const it = [...document.querySelectorAll(".el-dropdown-menu__item")].find((el) => (el.textContent || "").trim() === "English (en)");
  if (it) it.click();
});
await page.waitForTimeout(2000);

const en = await page.evaluate(() => ({
  btn: (document.querySelector(".wb-page .dp-view")?.textContent || "").replace(/\s+/g, " ").trim(),
  btnTitle: document.querySelector(".wb-page .dp-view .el-button")?.getAttribute("title") || "",
}));
console.log("英文按钮:", JSON.stringify(en));

// 打开弹窗看英文文案 + 截图
await page.evaluate(() => document.querySelector(".wb-page .dp-view .el-dropdown__caret-button")?.click());
await page.waitForTimeout(500);
await page.evaluate(() => {
  const it = [...document.querySelectorAll(".el-dropdown-menu__item")].filter((el) => (el.textContent || "").trim() === "Date column settings").pop();
  if (it) it.click();
});
await page.waitForTimeout(900);
const dlgEn = await page.evaluate(() => {
  const d = [...document.querySelectorAll(".dp-view-dlg")].filter((x) => x.offsetParent !== null).pop();
  return d ? (d.textContent || "").replace(/\s+/g, " ").trim() : "(无弹窗)";
});
console.log("英文弹窗:", JSON.stringify(dlgEn));
await page.screenshot({ path: "C:/Users/vigna/ego/day-plan-view-20261204/r-14-en.png" });

// 关弹窗 + 切回中文
await page.evaluate(() => {
  const d = [...document.querySelectorAll(".dp-view-dlg")].filter((x) => x.offsetParent !== null).pop();
  const b = [...(d?.querySelectorAll(".el-dialog__footer button") || [])].find((x) => /Close|关闭/.test((x.textContent || "").trim()));
  if (b) b.click();
});
await page.waitForTimeout(500);
await page.evaluate(() => {
  const btn = [...document.querySelectorAll("button")].find((b) => (b.textContent || "").trim() === "EN");
  if (btn) btn.click();
});
await page.waitForTimeout(600);
const langBtn = await page.evaluate(() => [...document.querySelectorAll("button")].map((b) => (b.textContent || "").trim()).filter((t) => t === "EN" || t === "中").join(","));
console.log("语言按钮:", langBtn);
