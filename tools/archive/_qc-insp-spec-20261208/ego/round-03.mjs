const task = await taskSpace("qc-insp-spec-20261208");
const page = task.page("p1");
const shotDir = "C:/Users/vigna/ego/qc-insp-spec-20261208";

// 放大窗口再量:左「单据选择」栏会挤压纸面,1274 宽下纸只有 429px(与本次改动无关的旧响应式行为)
try {
  const w = await page.cdp("Browser.getWindowForTarget", {});
  if (w && w.windowId) await task.cdp("Browser.setWindowBounds", { windowId: w.windowId, bounds: { windowState: "normal", width: 1600, height: 1000 } });
} catch (e) { console.log("resize skip: " + e.message); }
await page.waitForTimeout(800);

await page.goto("http://localhost:5173/#/panelx/list/QC_TC_IN?docNo=TCI-2026-11-0001", { timeout: 60000 });
await page.waitForTimeout(7000);
const info = await page.evaluate(() => {
  const sheet = document.querySelector(".approval-sheet");
  const rows = [...document.querySelectorAll(".q-vrun .q-pairs")];
  const box = (el) => { const r = el.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.x), y: Math.round(r.y) }; };
  return {
    viewport: { w: innerWidth, h: innerHeight },
    sheet: box(sheet),
    scene: [...document.querySelectorAll(".q-vrun .q-pairs")].map((r) => ({
      labels: [...r.querySelectorAll(".q-label")].map((l) => (l.textContent || "").trim()),
      text: (r.textContent || "").replace(/\s+/g, " ").trim(),
      box: box(r),
    })),
  };
});
console.log("QC_TC_IN wide: " + JSON.stringify(info, null, 2));
await page.screenshot({ path: shotDir + "/round-03-qc-tc-in-wide.png", fullPage: false });

// 检验数据记录同样在宽窗口下复核
await page.goto("http://localhost:5173/#/panelx/list/QC_INSP_REC?docNo=JYSJ-2026-11-0003", { timeout: 60000 });
await page.waitForTimeout(7000);
const rec = await page.evaluate(() => {
  const sheet = document.querySelector(".qc-rec-sheet");
  const box = (el) => { const r = el.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; };
  const rows = [...document.querySelectorAll(".qc-rec-sheet .qr-head-table tr")];
  return {
    viewport: { w: innerWidth, h: innerHeight },
    sheet: box(sheet),
    rows: rows.map((tr) => [...tr.querySelectorAll("th,td")].map((el) => (el.textContent || "").replace(/\s+/g, " ").trim())),
  };
});
console.log("QC_INSP_REC wide: " + JSON.stringify(rec, null, 2));
await page.screenshot({ path: shotDir + "/round-03-qc-insp-rec-wide.png", fullPage: false });

await task.finish({ keep: [] });
