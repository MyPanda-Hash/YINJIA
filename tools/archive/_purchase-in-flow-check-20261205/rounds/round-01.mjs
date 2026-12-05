const task = await taskSpace("material-out-check-20261205");
const page = task.page("p1");
await page.goto("http://36.140.66.163:8090/", { timeout: 40000 });
await page.waitForTimeout(4000);
try {
  const w = await page.cdp("Browser.getWindowForTarget", {});
  if (w && w.windowId) await task.cdp("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } });
  await page.waitForTimeout(500);
} catch (e) { console.log("restore skip: " + e.message); }
console.log(JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  hash: location.hash,
  title: document.title,
  bodyHead: (document.body.innerText || "").replace(/\s+/g, " ").slice(0, 300),
  hasLoginBtn: [...document.querySelectorAll("button")].some((b) => (b.textContent || "").includes("进入系统")),
})), null, 2));
await page.screenshot({ path: "C:/Users/Lenovo/ego/materialout-check-20261205/round-01.png" });
