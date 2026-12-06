const task = await taskSpace("qc-catalog-spec-20261208");
const page = task.page("p1");
const shotDir = "C:/Users/Lenovo/ego/qc-catalog-spec-20261208";

await page.goto("http://localhost:5173/#/panelx/list/QC_CATALOG", { timeout: 60000 });
// 等纸面容器出现(最多 30s);出不来也要把当场 DOM 抓下来看原因
let appeared = true;
try {
  await page.waitForSelector(".catalog-sheet, .cs-table", { state: "visible", timeout: 30000 });
} catch {
  appeared = false;
}
await page.waitForTimeout(1500);

try {
  const w = await page.cdp("Browser.getWindowForTarget", {});
  if (w && w.windowId) await task.cdp("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } });
  await page.waitForTimeout(400);
} catch (e) {
  console.log("restore window skip: " + e.message);
}

await page.screenshot({ path: shotDir + "/round-02.png" });

const info = await page.evaluate(() => {
  const txt = (document.body.innerText || "").replace(/\s+/g, " ").trim();
  const table = document.querySelector(".cs-table");
  const headerRows = table
    ? [...table.querySelectorAll("thead tr")].map((tr) =>
        [...tr.querySelectorAll("th")].map((th) => (th.textContent || "").replace(/\s+/g, " ").trim()))
    : [];
  const rows = table
    ? [...table.querySelectorAll("tbody tr")].slice(0, 6).map((tr) =>
        [...tr.querySelectorAll("td")].map((td) => (td.textContent || "").replace(/\s+/g, " ").trim()))
    : [];
  return {
    hash: location.hash,
    hasSheet: !!document.querySelector(".catalog-sheet"),
    hasTable: !!table,
    bodyHead: txt.slice(0, 400),
    headerRows,
    rows,
  };
});
console.log(JSON.stringify(info, null, 2));
if (!appeared) console.log("WARN: .catalog-sheet 未在 30s 内出现");

await task.finish({ keep: [] });
