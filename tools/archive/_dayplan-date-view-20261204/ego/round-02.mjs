// round-02.mjs — 逐条产线点开,量日期列数(挑日期列最多的线做隐藏/范围/天数验证)
const task = await taskSpace(42);
const page = task.page("p1");

try {
  const w = await page.cdp("Browser.getWindowForTarget", {});
  if (w && w.windowId) await task.cdp("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } });
  await page.waitForTimeout(300);
} catch (e) { console.log("restore skip: " + e.message); }

const names = await page.evaluate(() =>
  [...document.querySelectorAll(".wb-line")].map((el) => (el.querySelector(".wb-line-name")?.textContent || "").replace(/\s+/g, " ").trim()));

const rows = [];
for (const name of names) {
  const clicked = await page.evaluate((n) => {
    const el = [...document.querySelectorAll(".wb-line")].find((x) => (x.querySelector(".wb-line-name")?.textContent || "").replace(/\s+/g, " ").trim() === n);
    if (!el) return false;
    el.click();
    return true;
  }, name);
  if (!clicked) continue;
  await page.waitForTimeout(1500);
  const info = await page.evaluate(() => {
    const dates = [...document.querySelectorAll(".el-table__header .dp-head .dp-date")].map((el) => (el.textContent || "").replace(/\s+/g, " ").trim());
    const btn = document.querySelector(".dp-view");
    return {
      dates: dates.length,
      first: dates[0] || "",
      last: dates[dates.length - 1] || "",
      btn: btn ? (btn.textContent || "").replace(/\s+/g, " ").trim() : "(无按钮)",
    };
  });
  rows.push({ name, ...info });
}
console.log(JSON.stringify(rows, null, 1));

