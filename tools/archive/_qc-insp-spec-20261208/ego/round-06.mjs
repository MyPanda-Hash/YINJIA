const task = await taskSpace("qc-insp-spec-20261208");
const page = task.page("p1");
const shotDir = "C:/Users/vigna/ego/qc-insp-spec-20261208";

await page.goto("http://localhost:5173/#/panelx/list/QC_INSP_REC?docNo=JYSJ-2026-11-0002", { timeout: 60000 });
await page.waitForTimeout(7000);
const before = await page.evaluate(() => ({
  title: document.title,
  body: (document.body.innerText || "").split("\n").slice(0, 3),
  hasApprove: [...document.querySelectorAll("*")].some((el) => (el.textContent || "").trim() === "审批通过"),
}));
console.log("before: " + JSON.stringify(before));

const clicked = await page.evaluate(() => {
  const all = [...document.querySelectorAll("button, .el-button, [role='button']")];
  const btn = all.find((el) => (el.textContent || "").replace(/\s+/g, "").includes("审批通过"));
  if (!btn) return { ok: false, candidates: all.map((b) => (b.textContent || "").trim()).filter(Boolean).slice(0, 30) };
  btn.click();
  return { ok: true, text: (btn.textContent || "").trim() };
});
console.log("clicked: " + JSON.stringify(clicked));
await page.waitForTimeout(5000);

// 若弹了确认框/意见框,打印出来
const dialogs = await page.evaluate(() => [...document.querySelectorAll(".el-dialog, .el-message-box")].map((d) => (d.textContent || "").replace(/\s+/g, " ").trim().slice(0, 300)));
console.log("dialogs: " + JSON.stringify(dialogs));
const after = await page.evaluate(() => ({ title: document.title, hash: location.hash, body: (document.body.innerText || "").split("\n").slice(0, 8) }));
console.log("after: " + JSON.stringify(after));
await page.screenshot({ path: shotDir + "/round-06-after-approve.png" });
await task.finish({ keep: [] });
