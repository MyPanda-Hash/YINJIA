const task = await taskSpace("kingdee-batch-20261207");
const page = task.page("p1");

// 窗口恢复正常，避免最小化时截图失败
try {
  const w = await page.cdp("Browser.getWindowForTarget", {});
  if (w && w.windowId) await task.cdp("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } });
} catch (e) { console.log("restore skip: " + e.message); }

await page.goto("https://www.jdy.com/login").catch((e) => console.log("goto", e.message));
await page.waitForTimeout(1500);
console.log({ url: await page.url(), title: await page.title() });
await page.screenshot({ path: "D:/YINJIA-main/_scratch/ego-kingdee-batch-20261207/login-02.png" });

console.log("---- handing off to user ----");
const r = await task.handOff();
console.log("handOff returned:", JSON.stringify(r));
console.log({ url: await page.url(), title: await page.title() });
