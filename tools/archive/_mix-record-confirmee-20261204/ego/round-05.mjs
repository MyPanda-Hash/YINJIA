const task = await taskSpace("mix-confirm-diag");
const page = task.page("p1");
const OUT = "D:/YINJIA-main/_scratch/ego-mix-confirm-20261204";

// 选这张单 → 右侧出纸面
await page.click("text=PL2610210002");
await page.waitForTimeout(2500);

const paper = await page.evaluate(() => {
  const txt = document.body.innerText || "";
  const grab = (label) => {
    const m = txt.match(new RegExp(label + "\\s*\\n?\\s*([^\\n]{0,40})"));
    return m ? m[1].slice(0, 40) : "";
  };
  const rows = Array.from(document.querySelectorAll(".mr-sheet tbody tr, .sheet tbody tr, table tr"))
    .map((tr) => tr.innerText.replace(/\s+/g, " ").trim())
    .filter((s) => s && s.length > 10);
  return { rowsSample: rows.slice(0, 4), tail: txt.slice(-900) };
});
console.log(JSON.stringify(paper, null, 1));
try {
  const w = await page.cdp("Browser.getWindowForTarget", {});
  if (w && w.windowId) await task.cdp("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } });
} catch {}
await page.screenshot({ path: `${OUT}/after-deploy-paper.png` });
