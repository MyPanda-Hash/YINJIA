const task = await taskSpace("qc-insp-spec-20261208");
const page = task.page("p1");
await page.goto("http://localhost:5173/#/panelx/list/QC_INSP_REC?docNo=JYSJ-2026-11-0003", { timeout: 60000 });
await page.waitForTimeout(5000);
console.log(JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  title: document.title,
  inputs: [...document.querySelectorAll("input")].slice(0, 8).map((i) => ({ ph: i.placeholder, v: i.value, type: i.type })),
  body: (document.body.innerText || "").slice(0, 600),
})), null, 2));
await page.screenshot({ path: "C:/Users/vigna/ego/qc-insp-spec-20261208/diag.png" });
await task.finish({ keep: [] });
