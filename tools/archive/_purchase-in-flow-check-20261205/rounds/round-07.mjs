const task = await taskSpace("material-out-check-20261205");
const page = task.page("p1");
await page.goto("http://36.140.66.163:8090/#/sys/backup", { timeout: 40000 });
await page.waitForTimeout(5000);
try {
  const w = await page.cdp("Browser.getWindowForTarget", {});
  if (w && w.windowId) await task.cdp("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } });
  await page.waitForTimeout(500);
} catch (e) { console.log("restore skip: " + e.message); }
console.log(JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  text: (document.querySelector("#app") || document.body).innerText.replace(/\s+/g, " ").slice(0, 1500),
})), null, 2));
await page.screenshot({ path: "C:/Users/Lenovo/ego/materialout-check-20261205/round-07-backup.png" });
