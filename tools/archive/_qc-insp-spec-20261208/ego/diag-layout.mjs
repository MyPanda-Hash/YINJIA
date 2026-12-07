const task = await taskSpace("qc-insp-spec-20261208");
const page = task.page("p1");
await page.goto("http://localhost:5173/#/panelx/list/QC_TC_IN?docNo=TCI-2026-11-0001", { timeout: 60000 });
await page.waitForTimeout(6000);
const info = await page.evaluate(() => {
  const sheet = document.querySelector(".approval-sheet");
  const vrun = document.querySelector(".q-vrun");
  const vrows = document.querySelector(".q-vrows");
  const rows = [...document.querySelectorAll(".q-vrun .q-pairs")];
  const cs = (el) => el ? getComputedStyle(el) : null;
  const box = (el) => el ? el.getBoundingClientRect() : null;
  return {
    sheet: { box: box(sheet), zoom: cs(sheet)?.zoom, width: cs(sheet)?.width, minHeight: cs(sheet)?.minHeight, height: cs(sheet)?.height },
    vrun: { box: box(vrun), display: cs(vrun)?.display, height: cs(vrun)?.height, align: cs(vrun)?.alignItems },
    vrows: { box: box(vrows), display: cs(vrows)?.display, flexDirection: cs(vrows)?.flexDirection, height: cs(vrows)?.height },
    rows: rows.map((r) => ({ box: box(r), minH: cs(r)?.minHeight, h: cs(r)?.height, cls: r.className })),
    pairCells: rows.map((r) => [...r.querySelectorAll(".q-value")].map((v) => ({ box: box(v), h: cs(v)?.height, align: cs(v)?.alignItems }))),
    viewport: { w: innerWidth, h: innerHeight, dpr: devicePixelRatio },
    paperParent: (() => { const p = sheet?.parentElement; return p ? { cls: p.className, box: box(p), h: cs(p)?.height } : null })(),
  };
});
console.log(JSON.stringify(info, null, 2));
await page.screenshot({ path: "C:/Users/vigna/ego/qc-insp-spec-20261208/diag-layout.png" });
await task.finish({ keep: [] });
