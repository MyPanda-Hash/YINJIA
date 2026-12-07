const task = await taskSpace("qc-insp-spec-20261208");
const page = task.page("p1");
await page.goto("http://localhost:5173/#/panelx/list/QC_TC_IN?docNo=TCI-2026-11-0001", { timeout: 60000 });
await page.waitForTimeout(6000);
const info = await page.evaluate(() => {
  const row = document.querySelector(".q-vrun .q-pairs");
  const dump = (el, depth = 0) => {
    if (!el) return null;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return {
      tag: el.tagName, cls: el.className,
      text: (el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 60),
      rect: { w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.x), y: Math.round(r.y) },
      style: {
        display: cs.display, flex: cs.flex, flexDirection: cs.flexDirection, alignItems: cs.alignItems,
        height: cs.height, minHeight: cs.minHeight, padding: cs.padding, lineHeight: cs.lineHeight,
        position: cs.position, transform: cs.transform, writingMode: cs.writingMode,
      },
      children: depth < 4 ? [...el.children].map((c) => dump(c, depth + 1)) : [],
    };
  };
  const sheet = document.querySelector(".approval-sheet");
  return {
    rowHtml: row?.outerHTML?.slice(0, 2500),
    tree: dump(row, 0),
    sheet: { htmlHead: sheet?.outerHTML?.slice(0, 800) },
  };
});
console.log(JSON.stringify(info, null, 2));
await page.screenshot({ path: "C:/Users/vigna/ego/qc-insp-spec-20261208/diag-row.png" });
await task.finish({ keep: [] });
