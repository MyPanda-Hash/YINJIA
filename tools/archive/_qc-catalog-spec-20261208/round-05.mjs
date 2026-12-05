const task = await taskSpace("qc-catalog-spec-20261208");
const page = task.page("p1");
const shotDir = "C:/Users/Lenovo/ego/qc-catalog-spec-20261208";

await page.goto("http://localhost:5173/#/panelx/list/QC_CATALOG", { timeout: 60000 });
await page.waitForTimeout(3000);
try {
  await page.waitForSelector(".cs-table", { state: "visible", timeout: 20000 });
} catch {
  console.log("WARN: .cs-table 未出现");
}
await page.waitForTimeout(1200);

try {
  const w = await page.cdp("Browser.getWindowForTarget", {});
  if (w && w.windowId) await task.cdp("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } });
} catch (e) {
  console.log("restore window skip: " + e.message);
}

const info = await page.evaluate(() => {
  const table = document.querySelector(".cs-table");
  const factory = document.querySelector(".topbar .factory .factory-name") || document.querySelector(".factory .factory-name");
  return {
    factoryText: factory ? factory.textContent.trim() : null,
    header: table ? [...table.querySelectorAll("thead tr")].map((tr) => [...tr.querySelectorAll("th")].map((th) => (th.textContent || "").trim())) : [],
    rowCount: table ? table.querySelectorAll("tbody tr").length : 0,
    firstRows: table
      ? [...table.querySelectorAll("tbody tr")].slice(0, 6).map((tr) => [...tr.querySelectorAll("td")].map((td) => (td.textContent || "").replace(/\s+/g, " ").trim()))
      : [],
  };
});
console.log(JSON.stringify(info, null, 2));
await page.screenshot({ path: shotDir + "/round-05.png" });

await task.finish({ keep: [] });
