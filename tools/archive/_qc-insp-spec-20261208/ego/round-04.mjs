const task = await taskSpace("qc-insp-spec-20261208");
const page = task.page("p1");
const shotDir = "C:/Users/vigna/ego/qc-insp-spec-20261208";

await page.goto("http://localhost:5173/#/panelx/list/QC_TC_IN?docNo=TCI-2026-11-0001", { timeout: 60000 });
await page.waitForTimeout(7000);

// 收起左「单据选择」栏(用户截图里的形态):点击左栏右上角 «
const collapsed = await page.evaluate(() => {
  const el = document.querySelector(".dsr-coll");
  if (!el) return { ok: false, reason: "no .dsr-coll", rails: document.querySelectorAll(".doc-select-rail").length };
  el.click();
  return { ok: true };
});
await page.waitForTimeout(1200);
const info = await page.evaluate(() => {
  const sheet = document.querySelector(".approval-sheet");
  const rows = [...document.querySelectorAll(".q-vrun .q-pairs")];
  const box = (el) => { const r = el.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.x), y: Math.round(r.y) }; };
  return {
    rail: document.querySelector(".doc-select-rail")?.className || null,
    viewport: { w: innerWidth, h: innerHeight },
    sheet: box(sheet),
    rows: rows.map((r) => ({
      labels: [...r.querySelectorAll(".q-label")].map((l) => (l.textContent || "").trim()),
      text: (r.textContent || "").replace(/\s+/g, " ").trim(),
      box: box(r),
      values: [...r.querySelectorAll(".q-value")].map((v) => ({ w: Math.round(v.getBoundingClientRect().width), text: (v.textContent || "").trim() })),
    })),
  };
});
console.log("QC_TC_IN collapsed rail: " + JSON.stringify(info, null, 2));
try {
  const w = await page.cdp("Browser.getWindowForTarget", {});
  if (w && w.windowId) await task.cdp("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal" } });
} catch (e) { console.log("restore skip: " + e.message); }
await page.screenshot({ path: shotDir + "/round-04-qc-tc-in-collapsed.png" });

await task.finish({ keep: [] });
