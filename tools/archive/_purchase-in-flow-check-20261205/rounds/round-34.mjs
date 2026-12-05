const task = await taskSpace("material-out-check-20261205");
const page = task.page("p1");
const path = "D:/YINJIA-main/tools/archive/_purchase-in-flow-check-20261205/preview-20261205.pdf";
const parts = path.split("/");
const url = "file:///" + parts[0] + "/" + parts.slice(1).map((s) => encodeURIComponent(s)).join("/");
await page.goto(url, { timeout: 40000 });
await page.waitForTimeout(6000);
try {
  const w = await page.cdp("Browser.getWindowForTarget", {});
  if (w && w.windowId) await task.cdp("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } });
  await page.waitForTimeout(800);
} catch (e) { console.log("restore skip: " + e.message); }
console.log(JSON.stringify(await page.evaluate(() => ({ url: location.href, title: document.title }))));
await page.screenshot({ path: "C:/Users/Lenovo/ego/materialout-check-20261205/preview-table.png" });
