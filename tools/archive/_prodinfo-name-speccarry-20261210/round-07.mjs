const task = await taskSpace("prodinfo-name-spec-carry-20261210");
const page = task.page("p1");
await page.goto("http://localhost:5173/#/panelx/list/RD_SPEC_DOC?docNo=SD-2026-12-0001", { timeout: 30000 });
await page.waitForTimeout(4500);
console.log(await page.snapshot());
