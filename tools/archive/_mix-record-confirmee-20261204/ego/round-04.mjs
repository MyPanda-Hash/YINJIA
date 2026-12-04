const task = await taskSpace("mix-confirm-diag");
const page = task.page("p1");
const OUT = "D:/YINJIA-main/_scratch/ego-mix-confirm-20261204";

await page.waitForTimeout(2500);
const info = await page.evaluate(() => {
  const txt = document.body.innerText || "";
  const pick = (sel) => Array.from(document.querySelectorAll(sel)).map((n) => n.innerText.replace(/\s+/g, " ").trim());
  return {
    url: location.hash,
    draftWord: txt.includes("未保存"),
    leftRows: pick(".mr-item").slice(0, 8),
    tableRows: pick("tbody tr").slice(0, 8),
    body: txt.replace(/\n{2,}/g, "\n").slice(0, 1600),
  };
});
console.log(JSON.stringify(info, null, 1));
try {
  const w = await page.cdp("Browser.getWindowForTarget", {});
  if (w && w.windowId) await task.cdp("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } });
} catch {}
await page.screenshot({ path: `${OUT}/after-deploy-records-2.png` });
