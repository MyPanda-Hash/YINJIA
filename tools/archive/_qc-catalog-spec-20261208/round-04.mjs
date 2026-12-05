const task = await taskSpace("qc-catalog-spec-20261208");
const page = task.page("p1");

await page.goto("http://localhost:5173/#/panelx/list/QC_CATALOG?docNo=JYML-2026-09-0001", { timeout: 60000 });
await page.waitForTimeout(6000);

const out = await page.evaluate(async () => {
  const withTimeout = async (p, ms) => {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms);
    try {
      return await p(ctl.signal);
    } finally {
      clearTimeout(t);
    }
  };
  const res = { steps: [] };
  try {
    const r = await withTimeout(
      (signal) => fetch("/api/px/getFormDescriptor?panelCode=QC_CATALOG&code=JYML-2026-09-0001", { credentials: "include", signal }),
      12000,
    );
    const j = await r.json();
    const d = j && (j.data || j);
    const items = (d && d.detail && d.detail.items) || [];
    res.steps.push({ api: "getFormDescriptor", status: r.status, headKeys: d ? Object.keys(d).slice(0, 12) : null, itemCount: items.length, firstRow: items[0] || null });
  } catch (e) {
    res.steps.push({ api: "getFormDescriptor", error: String(e && e.message) });
  }
  return res;
});
console.log(JSON.stringify(out, null, 2));

await task.finish({ keep: [] });
