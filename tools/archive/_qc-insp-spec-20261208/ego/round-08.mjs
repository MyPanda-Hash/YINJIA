const task = await taskSpace("qc-insp-spec-20261208");
const page = task.page("p1");
const shotDir = "C:/Users/vigna/ego/qc-insp-spec-20261208";

await page.goto("http://localhost:5173/#/panelx/list/QC_INSP_REC?docNo=JYSJ-2026-11-0002", { timeout: 60000 });
await page.waitForTimeout(7000);

await page.click("text=审批通过", { timeout: 8000 });
await page.waitForTimeout(1200);
const dlg = await page.evaluate(() => {
  const d = [...document.querySelectorAll(".el-message-box, .el-dialog")].find((x) => (x.textContent || "").includes("确认审批通过"));
  return d ? (d.textContent || "").replace(/\s+/g, " ").trim().slice(0, 300) : null;
});
console.log("dialog: " + dlg);

// 点消息框里的「确认审批通过」
const confirmed = await page.evaluate(() => {
  const d = [...document.querySelectorAll(".el-message-box, .el-dialog")].find((x) => (x.textContent || "").includes("确认审批通过"));
  if (!d) return { ok: false, reason: "no dialog" };
  const btn = [...d.querySelectorAll("button")].find((b) => (b.textContent || "").includes("确认审批通过"));
  if (!btn) return { ok: false, reason: "no confirm button", btns: [...d.querySelectorAll("button")].map((b) => (b.textContent || "").trim()) };
  btn.click();
  return { ok: true };
});
console.log("confirmed: " + JSON.stringify(confirmed));
await page.waitForTimeout(8000);

const after = await page.evaluate(() => ({
  hash: location.hash,
  body: (document.body.innerText || "").split("\n").slice(0, 12),
  messages: [...document.querySelectorAll(".el-message, .el-message__content")].map((m) => (m.textContent || "").trim()).slice(0, 5),
  status: (document.querySelector(".approval-side")?.innerText || "").split("\n").slice(0, 6),
}));
console.log("after: " + JSON.stringify(after, null, 2));
await page.screenshot({ path: shotDir + "/round-08-approved.png" });
await task.finish({ keep: [] });
