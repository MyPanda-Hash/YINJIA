const task = await taskSpace("qc-insp-spec-20261208");
const page = task.page("p1");
const shotDir = "C:/Users/vigna/ego/qc-insp-spec-20261208";

await page.goto("http://localhost:5173/#/panelx/list/QC_INSP_REC?docNo=JYSJ-2026-11-0002", { timeout: 60000 });
await page.waitForTimeout(7000);

const where = await page.evaluate(() => {
  const hits = [...document.querySelectorAll("*")].filter((el) => {
    const t = (el.textContent || "").replace(/\s+/g, "");
    return t === "审批通过" && el.children.length === 0;
  });
  return hits.map((el) => ({ tag: el.tagName, cls: el.className, html: el.outerHTML.slice(0, 300) }));
});
console.log("hits: " + JSON.stringify(where, null, 2));

let clicked = null;
try {
  await page.click("text=审批通过", { timeout: 8000 });
  clicked = "page.click ok";
} catch (e) {
  clicked = "page.click failed: " + e.message;
  // 退回到 DOM 点击叶子节点/祖先
  await page.evaluate(() => {
    const leaf = [...document.querySelectorAll("*")].find((el) => (el.textContent || "").replace(/\s+/g, "") === "审批通过" && el.children.length === 0);
    const btn = leaf?.closest("button, .el-button, [role='button'], .side-btn, .approval-btn") || leaf;
    btn?.click();
  });
  clicked += " / dom click fallback";
}
console.log("clicked: " + clicked);
await page.waitForTimeout(5000);
const dialogs = await page.evaluate(() => [...document.querySelectorAll(".el-dialog, .el-message-box, .el-message")].map((d) => (d.textContent || "").replace(/\s+/g, " ").trim().slice(0, 400)));
console.log("dialogs: " + JSON.stringify(dialogs));
console.log("status: " + JSON.stringify(await page.evaluate(() => (document.querySelector(".approval-side")?.innerText || document.querySelector(".approval-rail")?.innerText || "").slice(0, 600))));
await page.screenshot({ path: shotDir + "/round-07-after-approve.png" });
await task.finish({ keep: [] });
