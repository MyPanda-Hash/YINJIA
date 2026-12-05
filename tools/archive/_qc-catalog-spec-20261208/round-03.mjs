const task = await taskSpace("qc-catalog-spec-20261208");
const page = task.page("p1");

await page.goto("http://localhost:5173/#/panelx/list/QC_CATALOG", { timeout: 60000 });
await page.waitForTimeout(4000);

const out = await page.evaluate(async () => {
  const call = async (url, body) => {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(body),
    });
    const text = await r.text();
    return { status: r.status, body: text.slice(0, 1200) };
  };
  const a = await call("/api/px/queryFormDataList", { panelCode: "QC_CATALOG", keyword: "" });
  const b = await call("/api/px/getPanelConfig", { panelCode: "QC_CATALOG" });
  return { list: a, configStatus: b.status, configHead: b.body.slice(0, 300) };
});
console.log(JSON.stringify(out, null, 2));

await task.finish({ keep: [] });
